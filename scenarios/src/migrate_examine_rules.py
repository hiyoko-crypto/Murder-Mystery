"""Migrate legacy scenario investigation rules into the knowledge graph.

Usage:
    python scenarios/src/migrate_examine_rules.py old.json migrated.json

The input is never overwritten. The output is written only after migration and
required-evidence reachability checks succeed.
"""

from __future__ import annotations

import argparse
import copy
import json
import re
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
from validator import validate_scenario  # noqa: E402


def _node_index(nodes: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    indexed: dict[str, dict[str, Any]] = {}
    for node in nodes:
        node_id = node.get("id")
        if not isinstance(node_id, str) or node_id in indexed:
            raise ValueError(f"Missing or duplicate node ID: {node_id!r}")
        indexed[node_id] = node
    return indexed


def _edge_index(edges: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    indexed: dict[str, dict[str, Any]] = {}
    for edge in edges:
        edge_id = edge.get("id")
        if not isinstance(edge_id, str) or edge_id in indexed:
            raise ValueError(f"Missing or duplicate edge ID: {edge_id!r}")
        indexed[edge_id] = edge
    return indexed


def _next_edge_id(edges: dict[str, dict[str, Any]]) -> str:
    used = {
        int(match.group(1))
        for edge_id in edges
        if (match := re.fullmatch(r"e(\d+)", edge_id))
    }
    number = max(used, default=0) + 1
    while f"e{number}" in edges:
        number += 1
    return f"e{number}"


def migrate_examine_rules(source: dict[str, Any]) -> dict[str, Any]:
    """Return a migrated copy of a scenario, preserving its other contents."""
    scenario = copy.deepcopy(source)
    rules = scenario.get("examine_rules")
    if not isinstance(rules, dict):
        raise ValueError("Scenario has no valid examine_rules object to migrate.")

    kg = scenario.get("knowledge_graph")
    if not isinstance(kg, dict) or not isinstance(kg.get("nodes"), list) or not isinstance(kg.get("edges"), list):
        raise ValueError("Scenario must contain knowledge_graph.nodes and knowledge_graph.edges arrays.")
    nodes = _node_index(kg["nodes"])
    edges = _edge_index(kg["edges"])
    for edge in edges.values():
        props = edge.setdefault("properties", {})
        if not isinstance(props, dict):
            raise ValueError(f"Edge {edge.get('id')} properties must be an object.")
        if "known_by" not in props and "visible_to" in props:
            props["known_by"] = copy.deepcopy(props["visible_to"])
        if "visible_to" not in props and "known_by" in props:
            props["visible_to"] = copy.deepcopy(props["known_by"])
        if "provenance" not in props:
            if props.get("player_discovery"):
                props["provenance"] = "discoverable_evidence"
            elif props.get("known_by") == "all":
                props["provenance"] = "public_report"
            else:
                props["provenance"] = "direct_observation"
        props.setdefault("time", "")
        props.setdefault("detail", "")
    locations = {
        node_id for node_id, node in nodes.items()
        if "Location" in node.get("labels", [])
    }
    items = {
        node_id for node_id, node in nodes.items()
        if "Item" in node.get("labels", [])
    }

    location_rules = rules.get("locations", {})
    item_rules = rules.get("items", {})
    if not isinstance(location_rules, dict) or not isinstance(item_rules, dict):
        raise ValueError("examine_rules.locations and examine_rules.items must be objects.")

    for location_id, rule in location_rules.items():
        if location_id not in locations:
            raise ValueError(f"examine_rules references missing Location node {location_id!r}.")
        if not isinstance(rule, dict):
            raise ValueError(f"Location rule for {location_id} must be an object.")
        props = nodes[location_id].setdefault("properties", {})
        if not isinstance(props, dict):
            raise ValueError(f"Location {location_id} properties must be an object.")
        for field in ("initially_available", "unlock_from_testimony"):
            if field in rule:
                if not isinstance(rule[field], bool):
                    raise ValueError(f"Location {location_id} {field} must be boolean.")
                props.setdefault(field, rule[field])
        if (
            not (isinstance(props.get("room_description"), str) and props["room_description"].strip())
            and isinstance(rule.get("description"), str)
            and rule["description"].strip()
        ):
            props["room_description"] = rule["description"]

        present_items = rule.get("items_present", [])
        if not isinstance(present_items, list):
            raise ValueError(f"Location {location_id} items_present must be an array.")
        for item_id in present_items:
            if item_id not in items:
                raise ValueError(f"Location {location_id} lists missing or non-Item node {item_id!r}.")
            _ensure_edge(
                edges, source_id=item_id, relation="FOUND_IN", target_id=location_id,
                discovery={"method": "examine_location", "target": location_id},
            )

        unlock_item = rule.get("unlock_from_item")
        if unlock_item:
            if unlock_item not in items:
                raise ValueError(f"Location {location_id} unlocks from missing or non-Item node {unlock_item!r}.")
            _ensure_edge(edges, source_id=unlock_item, relation="REVEALS", target_id=location_id)

    for item_id, rule in item_rules.items():
        if item_id not in items:
            raise ValueError(f"examine_rules references missing or non-Item node {item_id!r}.")
        if not isinstance(rule, dict):
            raise ValueError(f"Item rule for {item_id} must be an object.")
        unlock_location = rule.get("unlocks_location")
        if unlock_location:
            if unlock_location not in locations:
                raise ValueError(f"Item {item_id} unlocks missing or non-Location node {unlock_location!r}.")
            _ensure_edge(edges, source_id=item_id, relation="REVEALS", target_id=unlock_location)

    missing_locations = sorted(item_id for item_id in items if not any(
        edge.get("from") == item_id
        and edge.get("rel") == "FOUND_IN"
        and edge.get("to") in locations
        for edge in edges.values()
    ))
    if missing_locations:
        raise ValueError("Items still missing a FOUND_IN Location: " + ", ".join(missing_locations))

    scenario["knowledge_graph"]["edges"] = list(edges.values())
    del scenario["examine_rules"]
    return scenario


def _ensure_edge(
    edges: dict[str, dict[str, Any]],
    *,
    source_id: str,
    relation: str,
    target_id: str,
    discovery: dict[str, str] | None = None,
) -> None:
    matches = [
        edge for edge in edges.values()
        if edge.get("from") == source_id
        and edge.get("rel") == relation
        and edge.get("to") == target_id
    ]
    if relation == "REVEALS":
        other_targets = {
            edge.get("to") for edge in edges.values()
            if edge.get("from") == source_id and edge.get("rel") == "REVEALS"
        } - {target_id}
        if other_targets:
            raise ValueError(
                f"Item {source_id} has conflicting REVEALS targets: "
                + ", ".join(sorted(str(x) for x in other_targets | {target_id}))
            )
    if matches:
        edge = matches[0]
    else:
        edge_id = _next_edge_id(edges)
        edge = {
            "id": edge_id,
            "from": source_id,
            "rel": relation,
            "to": target_id,
            "properties": {
                "visible_to": [],
                "known_by": [],
                "provenance": "discoverable_evidence",
                "time": "",
                "detail": "",
                "player_discovery": {"method": "examine_item", "target": source_id},
            } if relation == "REVEALS" else {},
        }
        edges[edge_id] = edge

    props = edge.setdefault("properties", {})
    if not isinstance(props, dict):
        raise ValueError(f"Edge {edge.get('id')} properties must be an object.")
    if relation == "FOUND_IN":
        props.setdefault("visible_to", [])
        props.setdefault("known_by", [])
        props.setdefault("provenance", "discoverable_evidence")
        props.setdefault("time", "")
        props.setdefault("detail", "")
        props["player_discovery"] = discovery


def main() -> None:
    parser = argparse.ArgumentParser(description="Migrate examine_rules into KG edges and Location properties.")
    parser.add_argument("input", type=Path, help="Legacy scenario JSON (left unchanged).")
    parser.add_argument("output", type=Path, help="Destination for the migrated scenario JSON.")
    args = parser.parse_args()

    if args.input.resolve() == args.output.resolve():
        parser.error("input and output must be different paths; the input is preserved.")
    if args.output.exists():
        parser.error(f"output already exists: {args.output}")

    with args.input.open("r", encoding="utf-8") as handle:
        source = json.load(handle)
    migrated = migrate_examine_rules(source)
    if migrated.get("solution"):
        report = validate_scenario(migrated)
        unreachable = sorted(set(
            report.get("inaccessible_key_evidence_edges", [])
            + report.get("hidden_key_evidence_edges", [])
        ))
        if unreachable:
            raise ValueError("Required evidence is unreachable: " + ", ".join(unreachable))
        if not report.get("initial_locations"):
            raise ValueError("Migrated scenario has no initially available Location.")
        if not report.get("solvable"):
            raise ValueError(f"Migrated scenario remains {report.get('status')} under the KG acquisition check.")

    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open("x", encoding="utf-8") as handle:
        json.dump(migrated, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
    print(f"Migrated scenario written to {args.output}")


if __name__ == "__main__":
    main()
