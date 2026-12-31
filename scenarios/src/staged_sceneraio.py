"""
Stage-wise detective-game knowledge-graph generator.

Designed for an Ollama OpenAI-compatible endpoint, e.g.
    base_url = "http://localhost:11434/v1"

Pipeline:
  1. metadata + core nodes + murder mechanism
  2. ordinary/public edges + investigation properties on Location nodes
  3. hidden edges + suspects' visible/hidden edge subgraphs
  4. solution / proof_graph

Each stage writes a checkpoint, so you can stop, inspect, edit, and resume.
The model returns only the fragment requested for that stage; Python merges it
into one scenario JSON. No complete-story prose is requested.

Install:
    pip install openai

Example:
    python staged_scenario.py \
      --seed seed_prompt.txt \
      --template template.json \
      --example the_final_act.json \
      --model qwen2.5:7b \
      --base-url http://localhost:11434/v1 \
      --output output/scenario.json

Run one stage at a time:
    python staged_scenario.py ... --stage 1
    python staged_scenario.py ... --stage 2
    python staged_scenario.py ... --stage 3
    python staged_scenario.py ... --stage 4

To resume, use the same --output path. Existing output is loaded as checkpoint.
"""

from __future__ import annotations

import argparse
import copy
import json
import os
import re
import sys
import time
from pathlib import Path
from typing import Any, Callable

from openai import OpenAI


# ---------------------------------------------------------------------------
# JSON / file utilities
# ---------------------------------------------------------------------------

def read_json(path: str | Path) -> Any:
    with Path(path).open("r", encoding="utf-8") as f:
        return json.load(f)


def write_json(path: str | Path, data: Any) -> None:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    with tmp.open("w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")
    tmp.replace(path)


def parse_json_response(text: str) -> Any:
    """Parse JSON even if the model accidentally adds a Markdown fence."""
    s = text.strip()
    s = re.sub(r"^```(?:json)?\s*", "", s, flags=re.I)
    s = re.sub(r"\s*```$", "", s)
    try:
        return json.loads(s)
    except json.JSONDecodeError:
        decoder = json.JSONDecoder()
        for i, ch in enumerate(s):
            if ch in "[{":
                try:
                    obj, _ = decoder.raw_decode(s[i:])
                    return obj
                except json.JSONDecodeError:
                    pass
    raise ValueError("The model response did not contain valid JSON.")


def dump(data: Any) -> str:
    return json.dumps(data, ensure_ascii=False, indent=2)


def make_empty_scenario() -> dict:
    return {
        "scenario_id": "",
        "title": "",
        "setting": "",
        "murder_details": {},
        "knowledge_graph": {"nodes": [], "edges": []},
        "suspects": [],
        "solution": {},
        "display_names_ja": {},
    }


# ---------------------------------------------------------------------------
# Stage prompts
# ---------------------------------------------------------------------------

COMMON_RULES = r"""
You are generating structured data for an interactive detective game.
The player is the detective. LLM-driven characters play suspects / the killer.
There is NO linear story, no chapter, no scene narration, and no prose story to
write. Generate only the requested JSON data for a knowledge graph.

Hard constraints:
- Output exactly one JSON object. No Markdown, no commentary.
- Do not invent fields outside the requested fragment unless explicitly asked.
- IDs must be stable and unique. Node IDs start with "n_" (event nodes may use
  "ev_"); edge IDs use "e_" followed by a unique number, e.g. "e001".
- Every edge's from/to must refer to an existing node ID.
- Make the case logically solvable from evidence, not from arbitrary confession.
- Keep the true killer and true method internally consistent across all stages.
- Suspects should have plausible motives, access, knowledge, and alibis.
- Avoid contradictions in timestamps, geography, object ownership, and access.
- The murder method must be mechanically plausible within the setting.
- Red herrings must be explainable and must not accidentally prove guilt.
- Do not copy names, plot facts, or clues from the example file. The example is
  a format / quality reference only.
"""

STAGE1 = r"""
STAGE 1 — FOUNDATION: murder metadata, core nodes, and the true murder method.

Return exactly this shape:
{
  "scenario_id": "...",
  "title": "...",
  "setting": "...",
  "murder_details": {
    "time_of_murder": "...",
    "time_discovered": "...",
    "public_summary": "...",
    "summary": "...",
    "setting": "...",
    "weapon": "...",
    "action": "...",
    "locked_room_note": "..."
  },
  "nodes": [ ... ]
}

Node requirements:
- Include one victim node, 3–5 suspect nodes, one murder weapon / method node,
  the core crime-scene location, 2–5 other useful locations, and important
  physical evidence / information objects.
- Use the node structure:
  {"id":"n_...", "labels":["..."], "properties":{"name":"...", ...}}
- Character nodes should carry role, bio, and useful game-facing character
  information. Suspects should have guilty (boolean), tags, victim_connection,
  motive, alibi_claim, and interrogation_style when applicable.
- Only the actual killer has guilty=true.
- Evidence/item nodes should describe what the detective can inspect. Location
  nodes must have properties.room_description, initially_available (boolean),
  and unlock_from_testimony (boolean).
- Include enough core nodes to express the method and the locked-room / access
  problem, but do not generate edges yet.
- The private summary must state the actual method and killer truthfully.
- public_summary must not reveal the killer or the complete solution.
- The output is a data foundation, not a narrative story.
"""

STAGE2 = r"""
STAGE 2 — ORDINARY RELATIONSHIPS: generate non-hidden edges and investigation metadata.

You receive the complete Stage 1 result. Preserve all established facts.
Return exactly:
{
  "edges": [ ... ],
  "location_properties": {
    "n_location_id": {
      "room_description": "...",
      "initially_available": true,
      "unlock_from_testimony": false
    }
  }
}

location_properties must have exactly one entry for every Location node in the
current scenario. These are properties of those existing Location nodes; do not
create another rule section.

Ordinary edge structure must follow the reference example:
{
  "id":"e001",
  "from":"n_existing_node",
  "rel":"RELATION_NAME",
  "to":"n_existing_node",
  "properties":{
    "visible_to":"all",
    "known_by":"all",
    "provenance":"public_report",
    "time":"",
    "detail":""
  }
}

Use provenance values consistently, as appropriate:
- public_report
- public_hearsay
- discoverable_evidence
- direct_observation
- self_knowledge (normally reserved for Stage 3 hidden knowledge)

Every edge.properties must include all five template/example-compatible keys:
visible_to, known_by, provenance, time, and detail. Use an empty string for
time/detail when not applicable. Keep visible_to and known_by semantically
consistent: public facts use "all"; character-private facts use character ID
lists. For discoverable evidence, use known_by: [] and visible_to: [], then
include:
"player_discovery":{"method":"examine_location"|"examine_item",
                    "target":"existing_node_id"}
For public information use known_by: "all" and visible_to: "all".
For information known only to one or more characters but not deliberately hidden
from the detective, use known_by: ["n_character", ...] and choose a suitable
provenance. Do not mark any Stage 2 edge hidden_from_detective=true.

Generate a connected, useful graph:
- victim / crime / weapon / crime-scene relations
- physical evidence and where it is found
- location connectivity and possible access routes
- motives and relationships among suspects
- timeline, movements, alibis, witnesses
- relationships that establish opportunity or rule out suspects
- misleading clues / red herrings, without making them conclusive proof

- Every inspectable item/evidence node must have a `FOUND_IN` edge to its
  discovery Location. Mark that edge with
  `player_discovery: {"method":"examine_location","target":"<location id>"}`.
- `FOUND_IN` means the item is physically present at the destination Location.
- Set each Location's `room_description`, `initially_available`, and
  `unlock_from_testimony` in `location_properties`. At least one Location must
  have `initially_available: true`.
- If examining an item opens a location, add a `REVEALS` edge from that item to
  the Location. Do not encode this in node properties or a separate rules list.
- Use actual node IDs, never placeholder labels. Ensure every reference exists.
- Do not generate hidden edges or solution data in this stage.
"""

STAGE3 = r"""
STAGE 3 — HIDDEN KNOWLEDGE: generate hidden edges and suspect subgraphs.

You receive the current scenario with all nodes and ordinary edges.
Preserve all established facts and IDs. Return exactly:
{
  "hidden_edges": [ ... ],
  "suspects": [
    {
      "node_id":"n_suspect",
      "subgraph":{
        "visible_edges":["e001", ...],
        "hidden_edges":["e020", ...]
      }
    }
  ]
}

Hidden edge structure follows the example:
{
  "id":"e020",
  "from":"n_existing_node",
  "rel":"RELATION_NAME",
  "to":"n_existing_node",
  "properties":{
    "visible_to":["n_character"],
    "known_by":["n_character"],
    "provenance":"self_knowledge",
    "time":"",
    "detail":"...",
    "hidden_from_detective":true
  }
}

Hidden knowledge should encode what each suspect actually knows, especially:
- the killer's true actions, route, timing, preparation, and method;
- the killer's private knowledge that can expose them under interrogation;
- non-killer suspects' secrets, lies, suspicious actions, and knowledge gaps;
- who witnessed / learned / concealed particular facts.

Do not make every hidden edge killer knowledge. Give non-killer suspects secrets
that make them believable and create fair alternative hypotheses.
Use known_by to identify the character(s) who know each fact. For genuinely
private self-knowledge, use provenance="self_knowledge".
Only use hidden_from_detective=true for facts that the detective cannot directly
obtain merely by examining a location or item.

For each suspect node in the graph, include one suspects[] entry.
visible_edges must list edge IDs available to that suspect; hidden_edges must
list the edge IDs that this suspect knows but does not openly disclose.
Do not put unknown edge IDs in either list. Keep the lists consistent with
known_by and the edge's hidden status. Suspects' own private actions should
normally be in their hidden_edges list.
"""

STAGE4 = r"""
STAGE 4 — SOLUTION GRAPH: construct the proof graph using the existing edges.

You receive the complete graph, including hidden edges and suspect subgraphs.
Return exactly:
{
  "solution":{
    "killer_node":"n_killer",
    "key_evidence_edges":["e...", ...],
    "red_herring_edges":["e...", ...],
    "proof_graph":{
      "minimum_score":5,
      "groups":[
        {
          "id":"meaningful_group_id",
          "edge_ids":["e...", ...],
          "min_required":1,
          "weight":2,
          "required":true,
          "description":"..."
        }
      ]
    },
    "explanation":"..."
  }
}

Rules:
- killer_node must be the existing guilty suspect node.
- Every edge ID in key_evidence_edges, red_herring_edges, and groups.edge_ids
  must already exist in knowledge_graph.edges.
- The proof graph must be fair: a player who investigates and interrogates
  effectively can acquire enough facts to solve the case.
- Do not make a required proof group depend exclusively on an edge marked
  hidden_from_detective=true unless the game has a clear acquisition mechanism.
- Build multiple independent reasoning groups: method / opportunity / access /
  motive / contradiction or killer-specific knowledge.
- Use min_required <= len(edge_ids). Make weights and minimum_score coherent.
- Red herrings should be plausible but refutable using other edges.
- explanation is the private ground-truth reasoning chain, not a story.
- Do not add or modify nodes or edges in this stage.
"""


# ---------------------------------------------------------------------------
# Model call and stage validation
# ---------------------------------------------------------------------------

def call_model(
    client: OpenAI | None,
    *,
    model: str | None,
    system_prompt: str,
    payload: dict,
    max_tokens: int,
    temperature: float,
    retries: int,
    pause_seconds: float = 1.5,
    model_callable: Callable[..., str] | None = None,
) -> dict:
    if model_callable is None and (client is None or not model):
        raise ValueError("A client and model, or a custom model_callable, are required.")
    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": dump(payload)},
    ]
    last_error = None
    for attempt in range(retries + 1):
        try:
            # json_mode is intentionally not forced: local Ollama-compatible
            # servers / models differ in their response_format support.
            if model_callable is not None:
                text = model_callable(messages=messages, model=model)
            else:
                response = client.chat.completions.create(
                    model=model,
                    messages=messages,
                    temperature=temperature,
                    max_tokens=max_tokens,
                )
                text = response.choices[0].message.content or ""
            return parse_json_response(text)
        except Exception as exc:
            last_error = exc
            if attempt < retries:
                messages.append({
                    "role": "user",
                    "content": (
                        "Your previous response was invalid or the request failed. "
                        "Return the complete requested JSON object only. Error: "
                        + str(exc)
                    ),
                })
                time.sleep(pause_seconds)
    raise RuntimeError(f"Model call failed after {retries + 1} attempts: {last_error}")


def require_dict(data: Any, stage: int) -> dict:
    if not isinstance(data, dict):
        raise ValueError(f"Stage {stage} must return a JSON object.")
    return data


def validate_node_fragment(fragment: dict) -> None:
    nodes = fragment.get("nodes")
    if not isinstance(nodes, list) or not nodes:
        raise ValueError("Stage 1 must return a non-empty nodes array.")
    ids = []
    for node in nodes:
        if not isinstance(node, dict):
            raise ValueError("Every node must be an object.")
        node_id = node.get("id")
        if not isinstance(node_id, str) or not (node_id.startswith("n_") or node_id.startswith("ev_")):
            raise ValueError(f"Invalid node ID: {node_id!r}")
        if not isinstance(node.get("labels"), list) or not isinstance(node.get("properties"), dict):
            raise ValueError(f"Node {node_id} must contain labels[] and properties{{}}.")
        ids.append(node_id)
    if len(ids) != len(set(ids)):
        raise ValueError("Stage 1 contains duplicate node IDs.")


def validate_edge_fragment(edges: Any, existing_node_ids: set[str], existing_edge_ids: set[str]) -> None:
    if not isinstance(edges, list):
        raise ValueError("Edges must be an array.")
    seen = set(existing_edge_ids)
    for edge in edges:
        if not isinstance(edge, dict):
            raise ValueError("Every edge must be an object.")
        eid = edge.get("id")
        if not isinstance(eid, str) or not eid.startswith("e"):
            raise ValueError(f"Invalid edge ID: {eid!r}")
        if eid in seen:
            raise ValueError(f"Duplicate edge ID: {eid}")
        seen.add(eid)
        if edge.get("from") not in existing_node_ids or edge.get("to") not in existing_node_ids:
            raise ValueError(f"{eid} references a missing node: {edge.get('from')} -> {edge.get('to')}")
        if not isinstance(edge.get("rel"), str) or not isinstance(edge.get("properties"), dict):
            raise ValueError(f"{eid} must contain rel and properties object.")
        props = edge["properties"]
        required_props = {"visible_to", "known_by", "provenance", "time", "detail"}
        missing_props = required_props - set(props)
        if missing_props:
            raise ValueError(f"{eid} is missing template properties: {sorted(missing_props)}")


def validate_solution(solution: dict, node_ids: set[str], edge_ids: set[str]) -> None:
    if solution.get("killer_node") not in node_ids:
        raise ValueError("solution.killer_node does not reference an existing node.")
    refs = list(solution.get("key_evidence_edges", [])) + list(solution.get("red_herring_edges", []))
    proof = solution.get("proof_graph", {})
    for group in proof.get("groups", []):
        edge_list = group.get("edge_ids", [])
        if group.get("min_required", 1) > len(edge_list):
            raise ValueError(f"Proof group {group.get('id')} has min_required larger than edge_ids.")
        refs.extend(edge_list)
    missing = sorted(set(refs) - edge_ids)
    if missing:
        raise ValueError(f"Solution references nonexistent edge IDs: {missing}")


# ---------------------------------------------------------------------------
# Merge stages into a checkpoint
# ---------------------------------------------------------------------------

def run_stage(
    stage: int,
    scenario: dict,
    *,
    client: OpenAI | None,
    model: str | None,
    seed_text: str,
    template: dict,
    example: dict | None,
    max_tokens: int,
    temperature: float,
    retries: int,
    model_callable: Callable[..., str] | None = None,
) -> dict:
    system_prompts = {1: STAGE1, 2: STAGE2, 3: STAGE3, 4: STAGE4}
    context = {
        "seed_or_user_requirements": seed_text,
        "template_format_reference": template,
        "example_format_and_quality_reference": example,
        "current_scenario": scenario if stage > 1 else None,
    }
    fragment = require_dict(
        call_model(
            client,
            model=model,
            system_prompt=COMMON_RULES + "\n" + system_prompts[stage],
            payload=context,
            max_tokens=max_tokens,
            temperature=temperature,
            retries=retries,
            model_callable=model_callable,
        ),
        stage,
    )

    kg = scenario["knowledge_graph"]
    if stage == 1:
        for key in ("scenario_id", "title", "setting", "murder_details", "nodes"):
            if key not in fragment:
                raise ValueError(f"Stage 1 is missing required key: {key}")
        validate_node_fragment(fragment)
        scenario["scenario_id"] = fragment["scenario_id"]
        scenario["title"] = fragment["title"]
        scenario["setting"] = fragment["setting"]
        scenario["murder_details"] = fragment["murder_details"]
        kg["nodes"] = fragment["nodes"]

    elif stage == 2:
        node_ids = {n["id"] for n in kg["nodes"]}
        edges = fragment.get("edges")
        validate_edge_fragment(edges, node_ids, set())
        if "examine_rules" in fragment:
            raise ValueError("Stage 2 must not return examine_rules; use KG edges and Location properties.")
        location_properties = fragment.get("location_properties")
        locations = {n["id"]: n for n in kg["nodes"] if "Location" in n.get("labels", [])}
        item_ids = {
            n["id"] for n in kg["nodes"] if "Item" in n.get("labels", [])
        }
        if not isinstance(location_properties, dict) or set(location_properties) != set(locations):
            raise ValueError("Stage 2 must return location_properties for every Location node.")
        for location_id, props in location_properties.items():
            if not isinstance(props, dict):
                raise ValueError(f"Location properties for {location_id} must be an object.")
            if not isinstance(props.get("room_description"), str) or not props["room_description"].strip():
                raise ValueError(f"Location {location_id} needs a non-empty room_description.")
            for flag in ("initially_available", "unlock_from_testimony"):
                if not isinstance(props.get(flag), bool):
                    raise ValueError(f"Location {location_id} needs boolean {flag}.")
        if not any(props["initially_available"] for props in location_properties.values()):
            raise ValueError("At least one Location must be initially_available.")
        # The discovery trigger is fully determined by a physical placement edge.
        # Normalize it here instead of failing the whole stage for a model omission.
        for edge in edges:
            if edge.get("from") in item_ids and edge.get("rel") == "FOUND_IN" and edge.get("to") in locations:
                edge["properties"]["player_discovery"] = {
                    "method": "examine_location",
                    "target": edge["to"],
                }
        for node in kg["nodes"]:
            if "Item" not in node.get("labels", []):
                continue
            item_id = node["id"]
            location_edges = [
                e for e in edges
                if e.get("from") == item_id and e.get("rel") == "FOUND_IN"
                and e.get("to") in locations
            ]
            if not location_edges:
                raise ValueError(f"Inspectable item {item_id} needs a FOUND_IN edge to a Location.")
            for edge in location_edges:
                discovery = (edge.get("properties") or {}).get("player_discovery")
                if not isinstance(discovery, dict) or discovery.get("method") != "examine_location" or discovery.get("target") != edge.get("to"):
                    raise ValueError(f"FOUND_IN edge {edge.get('id')} needs matching examine_location discovery metadata.")
        for edge in edges:
            if edge.get("rel") == "REVEALS":
                source = next((n for n in kg["nodes"] if n.get("id") == edge.get("from")), None)
                if not source or "Item" not in source.get("labels", []) or edge.get("to") not in locations:
                    raise ValueError(f"REVEALS edge {edge.get('id')} must point from an Item to a Location.")
        scenario["knowledge_graph"]["edges"] = edges
        for location_id, props in location_properties.items():
            locations[location_id].setdefault("properties", {}).update(props)

    elif stage == 3:
        node_ids = {n["id"] for n in kg["nodes"]}
        existing_ids = {e["id"] for e in kg["edges"]}
        hidden_edges = fragment.get("hidden_edges")
        validate_edge_fragment(hidden_edges, node_ids, existing_ids)
        suspects = fragment.get("suspects")
        if not isinstance(suspects, list):
            raise ValueError("Stage 3 must return suspects array.")
        scenario["knowledge_graph"]["edges"].extend(hidden_edges)
        scenario["suspects"] = suspects
        all_edge_ids = {e["id"] for e in scenario["knowledge_graph"]["edges"]}
        for entry in suspects:
            sub = entry.get("subgraph", {})
            for field in ("visible_edges", "hidden_edges"):
                unknown = sorted(set(sub.get(field, [])) - all_edge_ids)
                if unknown:
                    raise ValueError(f"{entry.get('node_id')} {field} references unknown edges: {unknown}")

    elif stage == 4:
        solution = fragment.get("solution")
        if not isinstance(solution, dict):
            raise ValueError("Stage 4 must return a solution object.")
        node_ids = {n["id"] for n in kg["nodes"]}
        edge_ids = {e["id"] for e in kg["edges"]}
        validate_solution(solution, node_ids, edge_ids)
        scenario["solution"] = solution

    return scenario


def validate_whole_scenario(scenario: dict) -> list[str]:
    """Fast structural checks after generation; not a logical-solvability proof."""
    errors = []
    kg = scenario.get("knowledge_graph", {})
    nodes = kg.get("nodes", [])
    edges = kg.get("edges", [])
    if "examine_rules" in scenario:
        errors.append("Top-level examine_rules is obsolete; investigation data must be in the knowledge graph.")
    node_ids = [n.get("id") for n in nodes]
    edge_ids = [e.get("id") for e in edges]
    if len(node_ids) != len(set(node_ids)):
        errors.append("Duplicate node IDs.")
    if len(edge_ids) != len(set(edge_ids)):
        errors.append("Duplicate edge IDs.")
    node_set, edge_set = set(node_ids), set(edge_ids)
    for e in edges:
        if e.get("from") not in node_set or e.get("to") not in node_set:
            errors.append(f"Edge {e.get('id')} references missing node.")
        p = e.get("properties", {})
        # REVEALS is a game-mechanic edge; it intentionally carries no character
        # knowledge or provenance metadata.
        if e.get("rel") != "REVEALS":
            required_props = {"visible_to", "known_by", "provenance", "time", "detail"}
            missing_props = required_props - set(p)
            if missing_props:
                errors.append(f"Edge {e.get('id')} lacks properties: {sorted(missing_props)}")
    locations = {
        n.get("id"): n for n in nodes
        if isinstance(n, dict) and "Location" in n.get("labels", [])
    }
    items = [
        n for n in nodes
        if isinstance(n, dict) and "Item" in n.get("labels", [])
    ]
    for location_id, node in locations.items():
        props = node.get("properties", {})
        for field in ("room_description",):
            if not isinstance(props.get(field), str) or not props[field].strip():
                errors.append(f"Location {location_id} needs a non-empty {field}.")
        for field in ("initially_available", "unlock_from_testimony"):
            if not isinstance(props.get(field), bool):
                errors.append(f"Location {location_id} needs boolean {field}.")
    if locations and not any(
        node.get("properties", {}).get("initially_available") is True
        for node in locations.values()
    ):
        errors.append("At least one Location must be initially_available.")
    for item in items:
        item_id = item.get("id")
        location_edges = [
            edge for edge in edges
            if edge.get("from") == item_id and edge.get("rel") == "FOUND_IN"
            and edge.get("to") in locations
        ]
        if not location_edges:
            errors.append(f"Inspectable item {item_id} has no FOUND_IN edge.")
        for edge in location_edges:
            discovery = (edge.get("properties") or {}).get("player_discovery")
            if not isinstance(discovery, dict) or discovery.get("method") != "examine_location" or discovery.get("target") != edge.get("to"):
                errors.append(f"FOUND_IN edge {edge.get('id')} needs matching examine_location discovery metadata.")
    for edge in edges:
        if edge.get("rel") == "REVEALS":
            source = next((n for n in nodes if n.get("id") == edge.get("from")), None)
            if not source or "Item" not in source.get("labels", []) or edge.get("to") not in locations:
                errors.append(f"REVEALS edge {edge.get('id')} must point from an Item to a Location.")
    solution = scenario.get("solution", {})
    if solution:
        try:
            validate_solution(solution, node_set, edge_set)
        except Exception as exc:
            errors.append(str(exc))
    for suspect in scenario.get("suspects", []):
        if suspect.get("node_id") not in node_set:
            errors.append(f"Unknown suspect node: {suspect.get('node_id')}")
    return errors


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--seed", required=True, help="Text file containing scenario requirements / premise.")
    parser.add_argument("--template", required=True, help="Backend JSON template.")
    parser.add_argument("--example", default=None, help="Existing valid scenario JSON used as format reference.")
    parser.add_argument("--output", default="scenario_staged.json", help="Checkpoint and final output JSON.")
    parser.add_argument("--stage", type=int, choices=[1, 2, 3, 4], default=0,
                        help="Run only this stage. Default: run all missing stages in order.")
    parser.add_argument("--model", default="qwen3.5:9b")
    parser.add_argument("--base-url", default="http://localhost:11434/v1")
    parser.add_argument("--api-key", default=os.getenv("OPENAI_API_KEY", "ollama"))
    parser.add_argument("--max-tokens", type=int, default=16000,
                        help="Per-stage output token budget. Increase only for stages that truncate.")
    parser.add_argument("--temperature", type=float, default=0.3)
    parser.add_argument("--retries", type=int, default=1)
    args = parser.parse_args()

    seed_text = Path(args.seed).read_text(encoding="utf-8")
    template = read_json(args.template)
    example = read_json(args.example) if args.example else None
    output_path = Path(args.output)

    if output_path.exists():
        scenario = read_json(output_path)
        print(f"[resume] Loaded checkpoint: {output_path}")
    else:
        scenario = make_empty_scenario()

    client = OpenAI(api_key=args.api_key, base_url=args.base_url)

    stages = [args.stage] if args.stage else [1, 2, 3, 4]
    for stage in stages:
        print(f"\n===== STAGE {stage} =====", flush=True)
        scenario = run_stage(
            stage,
            scenario,
            client=client,
            model=args.model,
            seed_text=seed_text,
            template=template,
            example=example,
            max_tokens=args.max_tokens,
            temperature=args.temperature,
            retries=args.retries,
        )
        write_json(output_path, scenario)
        print(f"[saved] {output_path}", flush=True)
        print(
            f"[stats] nodes={len(scenario['knowledge_graph']['nodes'])}, "
            f"edges={len(scenario['knowledge_graph']['edges'])}, "
            f"suspects={len(scenario['suspects'])}",
            flush=True,
        )

    errors = validate_whole_scenario(scenario)
    if errors:
        print("\n[validation warnings]")
        for err in errors:
            print(" -", err)
    elif scenario.get("solution"):
        print("\n[validation] Basic structural checks passed.")
    else:
        print("\n[validation] Partial checkpoint saved; later stages remain.")

    print(f"\nOutput: {output_path.resolve()}")


if __name__ == "__main__":
    main()
