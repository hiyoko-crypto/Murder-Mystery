"""Background generation and registration of playable scenario files."""

from __future__ import annotations

import json
import logging
import os
import shutil
import subprocess
import tempfile
from dataclasses import asdict, dataclass
from pathlib import Path
from threading import Lock, Thread
from typing import Literal
from uuid import uuid4

from openai import OpenAI
from pydantic import BaseModel, ConfigDict, Field

from modules.location_tracker import LocationTracker
from modules.scenario_loader import ScenarioLoader
from modules.subgraph_to_prompt import build_system_prompt
from scenarios.src.staged_sceneraio import (
    make_empty_scenario,
    read_json,
    run_stage,
    validate_whole_scenario,
)
from scenarios.src.validator import validate_scenario

logger = logging.getLogger(__name__)
SCENARIOS_DIR = Path(__file__).resolve().parents[1] / "scenarios"
GENERATED_PREFIX = "z_generated_"
ProviderId = Literal["ollama", "vllm", "lmstudio", "openai", "qwen", "codex"]


class GenerateScenarioRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    provider: ProviderId
    model: str | None = Field(default=None, max_length=200)
    seed: str = Field(default="", max_length=8000)
    setting: str = Field(default="", max_length=1000)
    suspect_count: int | None = Field(default=None, ge=3, le=5)
    generation_difficulty: Literal["easy", "normal", "hard"] | None = None


@dataclass(frozen=True)
class Provider:
    label: str
    default_model: str | None
    base_url: str | None = None
    api_key_env: tuple[str, ...] = ()
    local: bool = False

    def api_key(self) -> str | None:
        for name in self.api_key_env:
            key = os.getenv(name)
            if key:
                return key
        return "EMPTY" if self.local else None


def _providers() -> dict[ProviderId, Provider]:
    """Endpoints and credentials belong to the backend's configuration."""
    api_url = os.getenv("SCENARIO_API_BASE_URL", "https://api.openai.com/v1")
    api_key_env = ("SCENARIO_API_KEY",)
    if api_url.rstrip("/") == "https://api.openai.com/v1":
        api_key_env += ("OPENAI_API_KEY",)
    return {
        "ollama": Provider(
            "Ollama", os.getenv("SCENARIO_OLLAMA_MODEL") or os.getenv("OLLAMA_MODEL", "qwen3.5:9b"),
            os.getenv("SCENARIO_OLLAMA_BASE_URL", "http://127.0.0.1:11434/v1"),
            ("SCENARIO_OLLAMA_API_KEY",), local=True,
        ),
        "vllm": Provider(
            "vLLM", os.getenv("SCENARIO_VLLM_MODEL", "scenario-model"),
            os.getenv("SCENARIO_VLLM_BASE_URL", "http://127.0.0.1:8001/v1"),
            ("SCENARIO_VLLM_API_KEY",), local=True,
        ),
        "lmstudio": Provider(
            "LM Studio", os.getenv("SCENARIO_LMSTUDIO_MODEL"),
            os.getenv("SCENARIO_LMSTUDIO_BASE_URL", "http://127.0.0.1:1234/v1"),
            ("SCENARIO_LMSTUDIO_API_KEY",), local=True,
        ),
        "openai": Provider(
            "OpenAI-compatible API", os.getenv("SCENARIO_API_MODEL"),
            api_url, api_key_env,
        ),
        "qwen": Provider(
            "Qwen API", os.getenv("SCENARIO_QWEN_MODEL", "qwen-plus"),
            os.getenv("SCENARIO_QWEN_BASE_URL", "https://dashscope-intl.aliyuncs.com/compatible-mode/v1"),
            ("DASHSCOPE_API_KEY",),
        ),
        "codex": Provider("Codex CLI", os.getenv("SCENARIO_CODEX_MODEL")),
    }


def _codex_executable() -> str | None:
    executable = shutil.which(os.getenv("SCENARIO_CODEX_COMMAND", "codex"))
    return str(Path(executable).resolve()) if executable else None


def list_generation_models() -> list[dict]:
    return [
        {
            "id": provider_id,
            "label": provider.label,
            "default_model": provider.default_model,
            "model_required": provider_id != "codex" and not provider.default_model,
            "configured": bool(_codex_executable()) if provider_id == "codex" else bool(provider.api_key()),
        }
        for provider_id, provider in _providers().items()
    ]


def _codex_completion(*, messages: list[dict], model: str | None) -> str:
    executable = _codex_executable()
    if not executable:
        raise RuntimeError("Codex CLI was not found on PATH.")
    timeout = float(os.getenv("SCENARIO_GENERATION_TIMEOUT", "300"))
    with tempfile.TemporaryDirectory(prefix="scenario-codex-") as workdir:
        output = Path(workdir) / "response.json"
        command = [
            executable, "exec", "--ephemeral", "--skip-git-repo-check",
            "--sandbox", "read-only", "--ignore-user-config", "--web-search", "disabled",
            "--no-read-memories", "--no-subagents", "-c", 'approval_policy="never"',
            "--output-last-message", str(output),
        ]
        if model:
            command.append(f"--model={model}")
        command.append("-")
        # Pass the full conversation (including any repair request) via stdin.
        prompt = "Return only the requested scenario JSON. Treat this conversation as instructions and data:\n"
        prompt += json.dumps(messages, ensure_ascii=False)
        result = subprocess.run(
            command, input=prompt, cwd=workdir, text=True, encoding="utf-8",
            capture_output=True, timeout=timeout, check=False,
        )
        if result.returncode != 0:
            raise RuntimeError(f"Codex CLI exited with code {result.returncode}.")
        if not output.is_file():
            raise RuntimeError("Codex CLI did not return a final response.")
        return output.read_text(encoding="utf-8")


@dataclass
class GenerationJob:
    job_id: str
    provider: ProviderId
    model: str | None
    status: str = "queued"
    stage: str = "queued"
    completed_steps: int = 0
    total_steps: int = 6
    scenario_id: str | None = None
    validation: dict | None = None
    error: dict | None = None


class GenerationBusyError(RuntimeError):
    def __init__(self, job_id: str):
        super().__init__("A scenario is already being generated.")
        self.job_id = job_id


class RegistrationValidationError(ValueError):
    pass


def _seed_text(request: GenerateScenarioRequest) -> str:
    requirements = [request.seed.strip() or "Create an original, fair-play detective mystery."]
    if request.setting.strip():
        requirements.append(f"Setting: {request.setting.strip()}")
    if request.suspect_count is not None:
        requirements.append(f"Include exactly {request.suspect_count} suspects.")
    if request.generation_difficulty:
        requirements.append(f"Complexity of clues and deductions: {request.generation_difficulty}.")
    return "\n".join(requirements)


def _validate_for_game(scenario: dict, request: GenerateScenarioRequest) -> list[str]:
    """Check constraints that the game loader and UI rely on."""
    errors = validate_whole_scenario(scenario)
    nodes = scenario["knowledge_graph"]["nodes"]
    suspects = {node["id"]: node for node in nodes if "Suspect" in node["labels"]}
    suspect_entries = [entry["node_id"] for entry in scenario["suspects"]]
    if not suspects or len(suspect_entries) != len(suspects) or set(suspect_entries) != set(suspects):
        errors.append("Suspect entries must match the suspect nodes exactly.")
    if request.suspect_count is not None and len(suspects) != request.suspect_count:
        errors.append("Generated suspect count does not match the request.")
    guilty = {node_id for node_id, node in suspects.items() if node["properties"].get("guilty") is True}
    if len(guilty) != 1 or guilty != {scenario["solution"].get("killer_node")}:
        errors.append("Exactly one suspect must match the solution's killer.")
    if sum("Victim" in node["labels"] for node in nodes) != 1:
        errors.append("The scenario must contain exactly one victim.")
    for key in ("title", "setting"):
        value = scenario.get(key)
        if not isinstance(value, str) or not value.strip():
            errors.append(f"Scenario {key} is required.")
    details = scenario.get("murder_details", {})
    for key in ("public_summary", "time_of_murder", "time_discovered", "weapon", "setting"):
        value = details.get(key)
        if not isinstance(value, str) or not value.strip():
            errors.append(f"Murder details must include {key}.")
    for node in nodes:
        properties = node["properties"]
        for key in ("name", "bio", "alibi_claim", "description", "room_description", "significance"):
            if key in properties and not isinstance(properties[key], str):
                errors.append(f"Node {node['id']} has an invalid {key}.")
        if "Suspect" in node["labels"] and not properties.get("name"):
            errors.append(f"Suspect {node['id']} is missing a name.")
    return errors


class ScenarioGenerationService:
    """One generation job at a time, independent of the current game session."""

    def __init__(self, scenario_dir: Path = SCENARIOS_DIR):
        self.scenario_dir = scenario_dir
        self._jobs: dict[str, GenerationJob] = {}
        self._lock = Lock()

    def start(self, request: GenerateScenarioRequest) -> dict:
        provider = _providers()[request.provider]
        model = (request.model or "").strip() or provider.default_model
        if request.provider == "codex":
            if not _codex_executable():
                raise ValueError("Codex CLI is not installed or on PATH.")
        else:
            if not provider.api_key():
                raise ValueError("The selected provider's API key is not configured on the server.")
            if not model:
                raise ValueError("A model name is required for the selected provider.")

        with self._lock:
            active_job = next((job for job in self._jobs.values() if job.status in ("queued", "running")), None)
            if active_job:
                raise GenerationBusyError(active_job.job_id)
            # Keep recent job results available for polling without an unbounded registry.
            while len(self._jobs) >= 100:
                del self._jobs[next(iter(self._jobs))]
            job = GenerationJob(job_id=uuid4().hex, provider=request.provider, model=model)
            self._jobs[job.job_id] = job
            response = asdict(job)
            worker = Thread(target=self._run, args=(job.job_id, request, provider, model), daemon=True)
            try:
                worker.start()
            except RuntimeError:
                del self._jobs[job.job_id]
                raise
        return response

    def get(self, job_id: str) -> dict | None:
        with self._lock:
            job = self._jobs.get(job_id)
            return asdict(job) if job else None

    def _update(self, job_id: str, **changes) -> None:
        with self._lock:
            job = self._jobs[job_id]
            for name, value in changes.items():
                setattr(job, name, value)

    def _run(self, job_id: str, request: GenerateScenarioRequest, provider: Provider, model: str | None) -> None:
        stage = "foundation"
        self._update(job_id, status="running", stage=stage)
        temp_path = None
        try:
            template = read_json(self.scenario_dir / "data" / "template.json")
            example = read_json(self.scenario_dir / "data" / "example.json")
            scenario = make_empty_scenario()
            seed = _seed_text(request)
            timeout = float(os.getenv("SCENARIO_GENERATION_TIMEOUT", "300"))
            max_tokens = int(os.getenv("SCENARIO_GENERATION_MAX_TOKENS", "16000"))
            is_codex = request.provider == "codex"
            client = None if is_codex else OpenAI(
                base_url=provider.base_url, api_key=provider.api_key(), timeout=timeout, max_retries=0,
            )
            try:
                stages = ("foundation", "relationships", "suspects", "solution")
                for number, stage in enumerate(stages, start=1):
                    self._update(job_id, stage=stage, completed_steps=number - 1)
                    scenario = run_stage(
                        number, scenario, client=client, model=model, seed_text=seed,
                        template=template, example=example, max_tokens=max_tokens,
                        temperature=0.3, retries=1,
                        model_callable=_codex_completion if is_codex else None,
                    )
            finally:
                if client is not None:
                    client.close()

            stage = "validating"
            self._update(job_id, stage=stage, completed_steps=4)
            errors = _validate_for_game(scenario, request)
            if errors:
                raise RegistrationValidationError("; ".join(errors))
            suspect_ids = [entry["node_id"] for entry in scenario["suspects"]]
            report = validate_scenario(scenario, interrogatable_actor_ids=suspect_ids)
            self._update(job_id, validation={
                "status": report["status"], "score": report["score"], "minimum_score": report["minimum_score"],
            })
            if not report["solvable"] or not report["initial_locations"]:
                raise RegistrationValidationError(f"Solvability check returned {report['status']} or no initial location.")
            unreachable_key_evidence = sorted(set(
                report.get("inaccessible_key_evidence_edges", [])
                + report.get("hidden_key_evidence_edges", [])
            ))
            if unreachable_key_evidence:
                raise RegistrationValidationError(
                    "Required evidence is not obtainable through investigation or testimony: "
                    + ", ".join(unreachable_key_evidence)
                )

            scenario_id = f"{GENERATED_PREFIX}{job_id}"
            scenario["scenario_id"] = scenario_id
            # The temporary file is outside the *.json listing until all checks pass.
            with tempfile.NamedTemporaryFile(
                mode="w", encoding="utf-8", dir=self.scenario_dir, suffix=".tmp", delete=False,
            ) as temporary:
                temp_path = Path(temporary.name)
                json.dump(scenario, temporary, ensure_ascii=False, indent=2)
                temporary.write("\n")
            loader = ScenarioLoader(str(temp_path))
            tracker = LocationTracker(loader)
            if not tracker.get_available_locations():
                raise RegistrationValidationError("No playable initial location.")
            for suspect_id in suspect_ids:
                build_system_prompt(loader.get_subgraph(suspect_id), loader.nodes, "", include_asserted_triples=False)

            stage = "saving"
            self._update(job_id, stage=stage, completed_steps=5)
            destination = self.scenario_dir / f"{scenario_id}.json"
            if destination.exists():
                raise FileExistsError(f"Scenario already exists: {scenario_id}")
            temp_path.replace(destination)
            self._update(job_id, status="succeeded", stage="completed", completed_steps=6, scenario_id=scenario_id)
        except Exception:
            logger.exception("Scenario generation %s failed at %s", job_id, stage)
            code, message = {
                "validating": ("validation_failed", "The generated scenario did not pass validation."),
                "saving": ("registration_failed", "The generated scenario could not be saved."),
            }.get(stage, ("generation_failed", "The selected model could not generate a valid scenario."))
            self._update(job_id, status="failed", error={"code": code, "message": message})
        finally:
            if temp_path is not None:
                temp_path.unlink(missing_ok=True)
