"""
FastAPI server connecting the React frontend to the KG-based GameSession.
"""

import os
import json
import glob
import asyncio
from contextlib import asynccontextmanager

from fastapi import Body, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from game_session import (
    DEFAULT_INDICT_ATTEMPTS,
    GameSession,
    validate_max_indict_attempts,
)
from modules.i18n import set_lang
from modules.scenario_generation import (
    GENERATED_PREFIX,
    GenerateScenarioRequest,
    GenerationBusyError,
    ScenarioGenerationService,
    list_generation_models,
)


# ── Session state ─────────────────────────────────────────────────────────────

_sessions: dict[str, GameSession] = {}   # lang → GameSession
scenario_json: dict | None = None
_current_scenario_path: str | None = None
_max_indict_attempts: int = DEFAULT_INDICT_ATTEMPTS

SCENARIO_GLOB = "scenarios/*.json"
scenario_generation = ScenarioGenerationService()


def _list_scenario_files() -> list[str]:
    files = sorted(glob.glob(SCENARIO_GLOB))
    return [f for f in files if "template" not in os.path.basename(f).lower()]


def _find_scenario() -> str | None:
    files = _list_scenario_files()
    return files[0] if files else None


def _load_scenario_by_path(path: str, max_indict_attempts: int | None = None) -> None:
    """(Re)loads the given scenario file as the active one for both languages.
    Used at startup and whenever the frontend explicitly picks a scenario."""
    global scenario_json, _current_scenario_path, _max_indict_attempts
    if max_indict_attempts is not None:
        _max_indict_attempts = validate_max_indict_attempts(max_indict_attempts)
    with open(path, encoding="utf-8") as f:
        scenario_json = json.load(f)
    _current_scenario_path = path
    _sessions.clear()
    for lang in ("en", "ja"):
        try:
            _sessions[lang] = GameSession(
                path,
                language=lang,
                max_indict_attempts=_max_indict_attempts,
            )
            print(
                f"[api] GameSession({lang}) loaded: {path} "
                f"(max_indict_attempts={_max_indict_attempts})"
            )
        except Exception as e:
            print(f"[api] GameSession({lang}) failed: {e}")


def _get_session(lang: str = "ja") -> GameSession:
    if lang not in _sessions:
        raise HTTPException(503, "Session not loaded")
    return _sessions[lang]


@asynccontextmanager
async def lifespan(app: FastAPI):
    path = _find_scenario()
    if path:
        _load_scenario_by_path(path)
    else:
        print("[api] No scenario found in scenarios/")
    yield


# ── App ───────────────────────────────────────────────────────────────────────

app = FastAPI(title="Holmes KG API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Models ────────────────────────────────────────────────────────────────────

class ChatRequest(BaseModel):
    suspect_id: str
    message: str
    lang: str = "ja"


class ChatResponse(BaseModel):
    text: str
    emotion: str = "neutral"
    unlocked_location: str | None = None


class IndictRequest(BaseModel):
    suspect_id: str
    reason: str
    lang: str = "ja"


class SelectScenarioRequest(BaseModel):
    scenario_id: str
    max_indict_attempts: int | None = None


class ResetRequest(BaseModel):
    max_indict_attempts: int | None = None


class SettingsRequest(BaseModel):
    max_indict_attempts: int


# ── Endpoints ─────────────────────────────────────────────────────────────────

@app.get("/health")
def health():
    return {
        "status": "ok",
        "sessions": list(_sessions.keys()),
        "scenario_loaded": scenario_json is not None,
    }


@app.get("/scenario")
def get_scenario():
    if scenario_json is None:
        raise HTTPException(404, "No scenario JSON found in scenarios/")
    # The solution stays on the server: it names the killer and explains the case.
    return {key: value for key, value in scenario_json.items() if key != "solution"}


@app.get("/scenarios")
def list_scenarios():
    entries = []
    for path in _list_scenario_files():
        scenario_id = os.path.basename(path).replace(".json", "")
        entry = {
            "id": scenario_id,
            "path": path,
            "active": path == _current_scenario_path,
            "generated": scenario_id.startswith(GENERATED_PREFIX),
        }
        try:
            with open(path, encoding="utf-8") as source:
                data = json.load(source)
            entry["title"] = data.get("title")
            entry["setting"] = data.get("setting")
            entry["suspect_count"] = len(data.get("suspects", []))
        except (OSError, ValueError, TypeError, AttributeError):
            # Preserve the existing list entry even when its metadata cannot be read.
            entry.update(title=None, setting=None, suspect_count=None)
        entries.append(entry)
    return entries


@app.get("/scenario_generation/models")
def generation_models():
    return list_generation_models()


@app.post("/scenario_generation", status_code=202)
def generate_scenario(req: GenerateScenarioRequest):
    try:
        return scenario_generation.start(req)
    except GenerationBusyError as exc:
        raise HTTPException(409, {"message": str(exc), "job_id": exc.job_id}) from exc
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@app.get("/scenario_generation/{job_id}")
def generation_status(job_id: str):
    job = scenario_generation.get(job_id)
    if job is None:
        raise HTTPException(404, "Scenario generation job not found")
    return job


@app.post("/select_scenario")
def select_scenario(req: SelectScenarioRequest):
    global _max_indict_attempts
    match = next(
        (f for f in _list_scenario_files() if os.path.basename(f).replace(".json", "") == req.scenario_id),
        None,
    )
    if not match:
        raise HTTPException(404, f"Scenario '{req.scenario_id}' not found")

    if req.max_indict_attempts is not None:
        try:
            validated = validate_max_indict_attempts(req.max_indict_attempts)
        except ValueError as e:
            raise HTTPException(400, str(e))
    else:
        validated = None

    # Rebuilding GameSession wipes its per-session Japanese translation cache
    # (each field in /briefing is a separate LLM call on a cache miss) — skip
    # the rebuild when re-selecting the scenario that's already active, unless
    # an attempt was already made and a new difficulty was requested.
    if match != _current_scenario_path:
        _load_scenario_by_path(match, max_indict_attempts=validated)
    elif validated is not None:
        _max_indict_attempts = validated
        try:
            for gs in _sessions.values():
                gs.set_max_indict_attempts(validated)
        except RuntimeError:
            _load_scenario_by_path(match, max_indict_attempts=validated)

    return {
        "status": "ok",
        "scenario_id": req.scenario_id,
        "max_indict_attempts": _max_indict_attempts,
    }


@app.post("/settings")
def update_settings(req: SettingsRequest):
    global _max_indict_attempts
    try:
        validated = validate_max_indict_attempts(req.max_indict_attempts)
    except ValueError as e:
        raise HTTPException(400, str(e))

    for gs in _sessions.values():
        try:
            gs.set_max_indict_attempts(validated)
        except RuntimeError as e:
            raise HTTPException(409, str(e))

    _max_indict_attempts = validated
    sample = next(iter(_sessions.values()), None)
    return {
        "status": "ok",
        "max_indict_attempts": _max_indict_attempts,
        "indict_attempts_used": sample.indict_attempts_used if sample else 0,
        "remaining_attempts": sample.remaining_indict_attempts if sample else _max_indict_attempts,
    }


@app.get("/briefing")
def briefing(lang: str = "ja"):
    gs = _get_session(lang)
    return gs.get_briefing()


@app.get("/state")
def get_state(lang: str = "ja"):
    gs = _get_session(lang)
    state = gs.get_state()
    return {
        "current_suspect_id": state.current_suspect_id,
        "suspects": [{"id": s.id, "name": s.name} for s in state.suspects],
        "available_locations": [
            {
                "id": l.id,
                "name": l.name,
                "examined": l.examined,
                "is_new": l.is_new,
                "item_ids": l.item_ids,
            }
            for l in state.available_locations
        ],
        "found_items": [
            {"id": i.id, "name": i.name, "description": i.description}
            for i in state.found_items
        ],
        "turn": state.turn,
        "max_indict_attempts": state.max_indict_attempts,
        "indict_attempts_used": state.indict_attempts_used,
        "remaining_attempts": state.remaining_attempts,
        "game_status": state.game_status,
    }


@app.post("/chat", response_model=ChatResponse)
async def chat(req: ChatRequest):
    gs = _get_session(req.lang)
    try:
        gs.switch_suspect(req.suspect_id)
    except ValueError as e:
        raise HTTPException(404, str(e))

    def _ask():
        set_lang(req.lang)
        return gs.ask(req.message)
    response_text = await asyncio.to_thread(_ask)

    new_locs = list(gs._new_location_ids)
    return ChatResponse(
        text=response_text,
        emotion="neutral",
        unlocked_location=new_locs[0] if new_locs else None,
    )


@app.post("/examine/location/{location_id}")
async def examine_location(location_id: str, lang: str = "ja", preview: bool = False):
    """preview=true returns the same contents without marking anything as examined or found."""
    gs = _get_session(lang)
    def _examine():
        set_lang(lang)
        return gs.examine_location(location_id, preview=preview)
    result = await asyncio.to_thread(_examine)
    return {
        "description": result.description,
        "newly_found": [
            {"id": i.id, "name": i.name, "description": i.description}
            for i in result.newly_found
        ],
        "already_found": [
            {"id": i.id, "name": i.name, "description": i.description}
            for i in result.already_found
        ],
        "unlocked_location": result.unlocked_location,
    }


@app.post("/examine/location/{location_id}/found/{item_id}")
def find_item(location_id: str, item_id: str, lang: str = "ja"):
    """Mark one item as found, when the player is actually shown it."""
    try:
        _get_session(lang).find_item(location_id, item_id)
    except ValueError as e:
        raise HTTPException(404, str(e))
    return {"status": "ok"}


@app.get("/examine/item/{item_id}")
async def examine_item(item_id: str, lang: str = "ja"):
    gs = _get_session(lang)
    def _examine_item():
        set_lang(lang)
        return gs.examine_item(item_id)
    result = await asyncio.to_thread(_examine_item)
    return {
        "name": result.name,
        "description": result.description,
        "significance": result.significance,
        "unlocked_location": result.unlocked_location,
    }


@app.post("/reset")
async def reset_sessions(req: ResetRequest | None = Body(default=None)):
    """Reinitialise all GameSession objects — equivalent to a backend restart."""
    global _max_indict_attempts
    path = _current_scenario_path or _find_scenario()
    if not path:
        raise HTTPException(503, "No scenario found")

    if req is not None and req.max_indict_attempts is not None:
        try:
            _max_indict_attempts = validate_max_indict_attempts(req.max_indict_attempts)
        except ValueError as e:
            raise HTTPException(400, str(e))

    for lang in ("en", "ja"):
        try:
            _sessions[lang] = GameSession(
                path,
                language=lang,
                max_indict_attempts=_max_indict_attempts,
            )
            print(
                f"[api] reset GameSession({lang}) "
                f"(max_indict_attempts={_max_indict_attempts})"
            )
        except Exception as e:
            print(f"[api] reset GameSession({lang}) failed: {e}")
    return {"status": "reset", "max_indict_attempts": _max_indict_attempts}


@app.post("/indict")
async def indict(req: IndictRequest):
    gs = _get_session(req.lang)
    def _indict():
        set_lang(req.lang)
        return gs.indict(req.suspect_id, req.reason)
    try:
        result = await asyncio.to_thread(_indict)
    except ValueError as e:
        raise HTTPException(404, str(e))
    except RuntimeError as e:
        raise HTTPException(409, str(e))
    return {
        "correct": result.correct,
        "accused_name": result.accused_name,
        "reason_accepted": result.reason_accepted,
        "won": result.won,
        "message": result.message,
        "game_status": result.game_status,
        "attempts_used": result.attempts_used,
        "max_attempts": result.max_attempts,
        "remaining_attempts": result.remaining_attempts,
        "feedback": result.feedback,
    }
