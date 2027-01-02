"""
Evaluate a reasoned indictment using KG edge extraction + rule-based scoring
and structured failure analysis.

The LLM maps free text to mentioned / contradicted KG edge IDs. The final
verdict and failure breakdown are strictly rule-based.
"""

import re

from modules.reason_edge_extractor import extract_reason_edges


_REL_TEMPLATES = {
    "FOUND_IN": "{src} was found in {dst}",
    "OWNS": "{src} owns {dst}",
    "ENGRAVED_WITH": "{src} is engraved with {dst}",
    "CONNECTS_TO": "{src} connects to {dst}",
    "ONLY_POSSIBLE_ENTRY_TO": "{src} is the only possible entry to {dst}",
    "LOCKED_FROM": "{src} was locked from inside {dst}",
    "HAD_NO_SIGN_OF": "{src} had no sign of {dst}",
    "OCCURRED_AT": "{src} occurred at {dst}",
    "PARTICIPATED_IN": "{src} participated in {dst}",
    "WITNESSED": "{src} witnessed {dst}",
    "DID_NOT_LEAVE": "{src} did not leave {dst}",
    "PREVENTED_ACCESS_TO": "{src} prevented access to {dst}",
    "CANNOT_ACCESS": "{src} could not access {dst}",
    "WRITTEN_BY": "{src} was written by {dst}",
    "HAS_MOTIVE": "{src} had a motive involving {dst}",
    "WROTE": "{src} wrote {dst}",
    "MODIFIED_BY": "{src} was modified by {dst}",
    "OVERLOOKS": "{src} overlooks {dst}",
    "HARDWIRED_TO": "{src} is hardwired to {dst}",
    "WAS_IN": "{src} was in {dst}",
    "ACCESSED": "{src} accessed {dst}",
    "WHITELISTED": "{src} whitelisted {dst}",
    "TRIGGERED_BLACKOUT_IN": "{src} triggered a blackout in {dst}",
}

_ITEM_LABELS = {"Item", "Evidence", "MurderWeapon"}
_NON_ITEM_LABELS = {"Location", "Character"}
_HONORIFIC_TOKENS = {"dr", "dr.", "mr", "mr.", "mrs", "mrs.", "ms", "ms.", "prof", "prof."}
_DIRECT_CONTRADICTION_RELS = {
    "DID_NOT_LEAVE",
    "PREVENTED_ACCESS_TO",
    "CANNOT_ACCESS",
    "HAD_NO_SIGN_OF",
    "LOCKED_FROM",
    "ONLY_POSSIBLE_ENTRY_TO",
    "WAS_IN",
}


def _normalize_for_match(text: str) -> str:
    return re.sub(r"[\s「」『』\"'()（）・,、。.:：]+", "", text.lower())


def _quote_grounded_in_text(quote: str, reason_text: str) -> bool:
    """Return True if quote actually appears in reason_text (rejects 'N/A' fabrications)."""
    if not reason_text:
        return True
    q = _normalize_for_match(quote or "")
    if len(q) < 2:
        return False
    if q.startswith("na") or "notmentioned" in q:
        return False
    norm_reason = _normalize_for_match(reason_text)
    if q in norm_reason:
        return True
    # Allow minor punctuation/ellipsis differences by checking a core slice
    if len(q) >= 8 and (q[:6] in norm_reason or q[-6:] in norm_reason):
        return True
    return False


def _suspect_aliases(node_id: str, nodes: dict, display_names: dict) -> list[str]:
    node = nodes.get(node_id, {})
    en_name = node.get("properties", {}).get("name", "")
    ja_name = display_names.get(en_name, "")
    aliases: list[str] = []

    if en_name:
        aliases.append(en_name.lower())
        for tok in re.split(r"[\s\-]+", en_name):
            clean = tok.strip(".,").lower()
            if len(clean) >= 3 and clean not in _HONORIFIC_TOKENS:
                aliases.append(clean)

    if ja_name:
        aliases.append(ja_name.lower())
        cleaned_ja = re.sub(r"(博士|医師|さん|氏|様)$", "", ja_name)
        if len(cleaned_ja) >= 2:
            aliases.append(cleaned_ja.lower())
        for tok in re.split(r"[・\s]+", cleaned_ja):
            if len(tok) >= 2:
                aliases.append(tok.lower())

    return list(dict.fromkeys(aliases))


def _edge_associated_suspects(
    edge_id: str,
    groups: list[dict],
    nodes: dict,
    edges: dict,
) -> set[str]:
    """Return Suspect node IDs directly tied to edge_id or to its proof group."""
    edge = edges.get(edge_id)
    if not edge:
        return set()

    suspects: set[str] = set()
    for nid in (edge.get("from"), edge.get("to")):
        node = nodes.get(nid)
        if node and "Suspect" in node.get("labels", []):
            suspects.add(nid)

    if suspects:
        return suspects

    # Also check whether the edge belongs to a non-required group tied to specific suspect(s)
    # (e.g. an event node like "Leo's Backstage Pass Revoked" inside leo_cleared).
    for g in groups:
        if g.get("required") or edge_id not in g.get("edge_ids", []):
            continue
        for geid in g.get("edge_ids", []):
            gedge = edges.get(geid)
            if not gedge:
                continue
            for nid in (gedge.get("from"), gedge.get("to")):
                node = nodes.get(nid)
                if node and "Suspect" in node.get("labels", []):
                    suspects.add(nid)
    return suspects


def _edge_suspect_grounded(
    edge_id: str,
    accused_node_id: str,
    reason_text: str,
    groups: list[dict],
    nodes: dict,
    edges: dict,
    display_names: dict,
) -> bool:
    """If an edge involves a Suspect (directly or via its clearing group), require them to be accused or mentioned."""
    if not reason_text:
        return True
    suspects = _edge_associated_suspects(edge_id, groups, nodes, edges)
    if not suspects:
        return True

    lower_reason = reason_text.lower()
    for nid in suspects:
        if nid == accused_node_id:
            continue
        aliases = _suspect_aliases(nid, nodes, display_names)
        if not any(alias in lower_reason for alias in aliases):
            return False
    return True


def _deduplicate_contradictions(
    contradicted_edge_ids: list[str],
    best_contradicted: dict[str, dict],
    groups: list[dict],
    edges: dict,
) -> list[str]:
    """Keep at most one contradiction per (proof_group, quote) to avoid duplicate alibi cards."""
    edge_to_group: dict[str, str] = {}
    for g in groups:
        gid = g.get("id", "")
        for eid in g.get("edge_ids", []):
            edge_to_group[eid] = gid

    def priority(eid: str) -> tuple[int, float]:
        rel = edges.get(eid, {}).get("rel", "")
        conf = float(best_contradicted.get(eid, {}).get("confidence", 0.0))
        return (1 if rel in _DIRECT_CONTRADICTION_RELS else 0, conf)

    chosen: dict[tuple[str, str], str] = {}
    order: list[tuple[str, str]] = []
    for eid in contradicted_edge_ids:
        gid = edge_to_group.get(eid, eid)
        quote_key = _normalize_for_match(best_contradicted.get(eid, {}).get("quote", ""))
        bucket = (gid, quote_key)
        if bucket not in chosen:
            chosen[bucket] = eid
            order.append(bucket)
        elif priority(eid) > priority(chosen[bucket]):
            chosen[bucket] = eid

    return [chosen[b] for b in order]


def _node_name(node_id: str, nodes: dict) -> str:
    node = nodes.get(node_id)
    if not node:
        return node_id
    return node.get("properties", {}).get("name", node_id)


def _describe_edge(edge_id: str, nodes: dict, edges: dict) -> str:
    """Render a KG edge as a concise human-readable English fact."""
    edge = edges.get(edge_id)
    if not edge:
        return edge_id

    src = _node_name(edge.get("from", ""), nodes)
    dst = _node_name(edge.get("to", ""), nodes)
    rel = edge.get("rel", "")
    props = edge.get("properties", {})

    template = _REL_TEMPLATES.get(rel)
    if template:
        text = template.format(src=src, dst=dst)
    else:
        rel_phrase = rel.lower().replace("_", " ") if rel else "is linked to"
        text = f"{src} {rel_phrase} {dst}"

    if props.get("time"):
        text += f" at {props['time']}"
    if props.get("detail"):
        text += f" ({props['detail']})"
    return text


def _evaluate_groups(
    mentioned_edge_ids: set,
    groups: list,
    contradicted_edge_ids: set | None = None,
) -> tuple[list, list, int]:
    passed = []
    failed = []
    score = 0
    contradicted_set = contradicted_edge_ids or set()

    for idx, group in enumerate(groups):
        edge_ids = set(group.get("edge_ids", []))
        matched = sorted(edge_ids & mentioned_edge_ids)
        contradicted_in_group = sorted(edge_ids & contradicted_set)
        min_required = int(group.get("min_required", len(edge_ids) or 1))
        passed_group = len(matched) >= min_required and not contradicted_in_group
        result = {
            "id": group.get("id", ""),
            "matched_edge_ids": matched,
            "contradicted_edge_ids": contradicted_in_group,
            "required_edge_ids": sorted(edge_ids),
            "min_required": min_required,
            "weight": int(group.get("weight", 0)),
            "required": bool(group.get("required", False)),
            "description": group.get("description", ""),
            "_order": idx,
        }

        if passed_group:
            score += result["weight"]
            passed.append(result)
        else:
            failed.append(result)

    return passed, failed, score


def _proof_graph_subgraph(groups: list, nodes: dict, edges: dict) -> tuple[dict, dict]:
    """Restrict nodes/edges to what the proof graph scores against."""
    return _evaluation_subgraph(groups, [], nodes, edges)


def _evaluation_subgraph(
    groups: list,
    red_herring_edge_ids: list,
    nodes: dict,
    edges: dict,
) -> tuple[dict, dict]:
    """Restrict nodes/edges to proof_graph groups plus red_herring_edges.

    This keeps the extractor prompt compact while allowing detection of both
    valid proof evidence, red herrings, and contradictions against known facts.
    """
    scoped_edge_ids = {
        edge_id
        for group in groups
        for edge_id in group.get("edge_ids", [])
    }
    scoped_edge_ids.update(red_herring_edge_ids or [])

    scoped_edges = {eid: edges[eid] for eid in scoped_edge_ids if eid in edges}

    node_ids = set()
    for edge in scoped_edges.values():
        node_ids.add(edge.get("from"))
        node_ids.add(edge.get("to"))
    scoped_nodes = {nid: nodes[nid] for nid in node_ids if nid in nodes}

    return scoped_nodes, scoped_edges


def _find_accused_context_groups(accused_node_id: str, groups: list, edges: dict) -> list[dict]:
    """Find non-required proof groups whose edges directly reference the accused suspect."""
    matched_groups = []
    for group in groups:
        if group.get("required"):
            continue
        for eid in group.get("edge_ids", []):
            edge = edges.get(eid)
            if not edge:
                continue
            if edge.get("from") == accused_node_id or edge.get("to") == accused_node_id:
                matched_groups.append(group)
                break
    return matched_groups


def _undiscovered_items_for_edges(
    edge_ids: list[str],
    nodes: dict,
    edges: dict,
    found_item_ids: set[str] | None,
) -> list[str]:
    """Return names of item nodes referenced by edge_ids that the player has not found yet."""
    if found_item_ids is None:
        return []

    missing_names = []
    seen_ids = set()
    for eid in edge_ids:
        edge = edges.get(eid)
        if not edge:
            continue
        candidate_ids = [edge.get("from"), edge.get("to")]
        discovery = edge.get("properties", {}).get("player_discovery")
        if isinstance(discovery, dict) and discovery.get("method") == "examine_item":
            candidate_ids.append(discovery.get("target"))

        for nid in candidate_ids:
            if not nid or nid in seen_ids or nid in found_item_ids:
                continue
            node = nodes.get(nid)
            if not node:
                continue
            labels = set(node.get("labels", []))
            if (labels & _ITEM_LABELS) and not (labels & _NON_ITEM_LABELS):
                seen_ids.add(nid)
                missing_names.append(_node_name(nid, nodes))
    return missing_names


def _best_match_by_edge(matches: list[dict]) -> dict[str, dict]:
    best: dict[str, dict] = {}
    for match in matches:
        eid = match.get("edge_id")
        if not eid:
            continue
        prev = best.get(eid)
        if prev is None or match.get("confidence", 0.0) > prev.get("confidence", 0.0):
            best[eid] = match
    return best


def _build_failure_summary(
    accused_name: str,
    accused_correct: bool,
    reason_accepted: bool,
    failed_required_groups: list,
    has_red_herring: bool,
    has_contradiction: bool,
) -> str:
    if not accused_correct:
        if reason_accepted:
            base = f"Your reasoning covers key evidence, but {accused_name} is not the murderer."
        else:
            base = f"{accused_name} is not the murderer, and your reasoning does not establish the real culprit."
    elif failed_required_groups:
        base = "You named the right suspect, but decisive evidence is missing from your reasoning."
    else:
        base = "You named the right suspect and cited decisive evidence, but additional supporting facts are needed."

    extras = []
    if has_contradiction:
        extras.append("Some of your claims contradict established facts.")
    if has_red_herring:
        extras.append("You also relied on a misleading clue.")
    if extras:
        return f"{base} {' '.join(extras)}"
    return base


def _strip_internal_group_fields(groups: list[dict]) -> list[dict]:
    return [
        {k: v for k, v in g.items() if not k.startswith("_")}
        for g in groups
    ]


def evaluate_indictment_from_extraction(
    accused_node_id: str,
    extraction: dict,
    loader,
    found_item_ids: set[str] | None = None,
    reason_text: str = "",
) -> dict:
    """Rule-based indictment scoring and 2-axis failure analysis from an extraction dict.

    Split out from evaluate_indictment() so the rule-based logic can be unit-tested
    deterministically without invoking the LLM.
    """
    solution = loader.data.get("solution", {})
    proof_graph = solution.get("proof_graph", {})
    groups = proof_graph.get("groups", [])
    minimum_score = int(proof_graph.get("minimum_score", 0))
    red_herring_edge_ids = list(solution.get("red_herring_edges", []))
    red_herring_set = set(red_herring_edge_ids)
    display_names = loader.get_display_names_ja()

    accused_correct = accused_node_id == solution.get("killer_node")
    accused_name = _node_name(accused_node_id, loader.nodes)

    mentioned_edge_ids = set(extraction.get("mentioned_edge_ids", []))
    raw_contradicted_edge_ids = list(extraction.get("contradicted_edge_ids", []))
    weak_mentioned_edges = list(extraction.get("weak_mentioned_edges", []))
    extraction_error = extraction.get("llm_error")

    best_mentioned = _best_match_by_edge(extraction.get("mentioned_edges", []))
    best_contradicted = _best_match_by_edge(extraction.get("contradicted_edges", []))

    # Deterministic grounding filters to remove ungrounded LLM hallucinations
    grounded_contradicted_ids = [
        eid
        for eid in raw_contradicted_edge_ids
        if _edge_suspect_grounded(eid, accused_node_id, reason_text, groups, loader.nodes, loader.edges, display_names)
        and _quote_grounded_in_text(best_contradicted.get(eid, {}).get("quote", ""), reason_text)
    ]
    contradicted_edge_ids = _deduplicate_contradictions(
        grounded_contradicted_ids,
        best_contradicted,
        groups,
        loader.edges,
    )

    red_herring_hits = sorted(
        eid
        for eid in (mentioned_edge_ids & red_herring_set)
        if _edge_suspect_grounded(eid, accused_node_id, reason_text, groups, loader.nodes, loader.edges, display_names)
    )

    passed_groups, failed_groups, score = _evaluate_groups(
        mentioned_edge_ids,
        groups,
        contradicted_edge_ids=set(grounded_contradicted_ids),
    )
    failed_required_groups = [g for g in failed_groups if g["required"]]

    reason_accepted = (
        extraction_error is None
        and not failed_required_groups
        and score >= minimum_score
    )
    won = accused_correct and reason_accepted

    passed_points = [
        {"group_id": g["id"], "detail": g["description"]}
        for g in passed_groups
        if g.get("description")
    ]

    if extraction_error is not None:
        feedback = {
            "failure_reasons": ["extraction_error"],
            "summary": "Could not analyze your reasoning due to a temporary parsing error. Please try again.",
            "passed_points": [],
            "wrong_points": [],
            "missing_points": [],
        }
    elif won:
        feedback = {
            "failure_reasons": [],
            "summary": "Your accusation and reasoning establish the case.",
            "passed_points": passed_points,
            "wrong_points": [],
            "missing_points": [],
        }
    else:
        failure_reasons: list[str] = []
        wrong_points: list[dict] = []
        missing_points: list[dict] = []

        # ── Axis A: Where the reasoning was wrong ─────────────────────
        accused_context_group_ids: set[str] = set()
        if not accused_correct:
            failure_reasons.append("wrong_culprit")
            ctx_groups = _find_accused_context_groups(accused_node_id, groups, loader.edges)
            accused_context_group_ids = {g.get("id", "") for g in ctx_groups}
            ctx_descs = [g.get("description", "") for g in ctx_groups if g.get("description")]
            if ctx_descs:
                detail = f"{accused_name} is not the murderer. {' '.join(ctx_descs)}"
            else:
                detail = f"{accused_name} is not the murderer."
            wrong_points.append({
                "type": "wrong_culprit",
                "accused_id": accused_node_id,
                "detail": detail,
            })

        if red_herring_hits:
            failure_reasons.append("red_herring")
            for eid in red_herring_hits:
                match = best_mentioned.get(eid, {})
                fact = _describe_edge(eid, loader.nodes, loader.edges)
                wrong_points.append({
                    "type": "red_herring",
                    "edge_id": eid,
                    "quote": match.get("quote", ""),
                    "fact": fact,
                    "detail": f"'{fact}' is a misleading clue and does not prove who committed the murder.",
                })

        if contradicted_edge_ids:
            failure_reasons.append("contradiction")
            for eid in contradicted_edge_ids:
                entry = best_contradicted.get(eid, {})
                fact = _describe_edge(eid, loader.nodes, loader.edges)
                claim = entry.get("claim", "").strip()
                quote = entry.get("quote", "").strip()
                if quote:
                    detail = f"Your statement ('{quote}') contradicts the established fact: {fact}."
                elif claim:
                    detail = f"Your claim ('{claim}') contradicts the established fact: {fact}."
                else:
                    detail = f"Part of your reasoning contradicts the established fact: {fact}."
                wrong_points.append({
                    "type": "contradiction",
                    "edge_id": eid,
                    "claim": quote or claim,
                    "quote": quote,
                    "fact": fact,
                    "detail": detail,
                })

        # ── Axis B: What evidence/grounds were missing (no scores) ────
        weak_by_edge = {w["edge_id"]: w for w in weak_mentioned_edges if "edge_id" in w}

        if failed_required_groups:
            failure_reasons.append("missing_required_evidence")
            for g in failed_required_groups:
                matched_set = set(g["matched_edge_ids"])
                missing_eids = [eid for eid in g["required_edge_ids"] if eid not in matched_set]
                weak_in_group = [
                    {
                        "edge_id": eid,
                        "fact": _describe_edge(eid, loader.nodes, loader.edges),
                        "quote": weak_by_edge[eid].get("quote", ""),
                    }
                    for eid in missing_eids
                    if eid in weak_by_edge
                ]
                missing_points.append({
                    "importance": "required",
                    "group_id": g["id"],
                    "detail": g["description"],
                    "matched_facts": [
                        _describe_edge(eid, loader.nodes, loader.edges)
                        for eid in g["matched_edge_ids"]
                    ],
                    "missing_facts": [
                        _describe_edge(eid, loader.nodes, loader.edges)
                        for eid in missing_eids
                    ],
                    "weak_mentions": weak_in_group,
                    "undiscovered_items": _undiscovered_items_for_edges(
                        missing_eids, loader.nodes, loader.edges, found_item_ids
                    ),
                })

        # Supporting evidence examples: ranked internally by weight (never exposed as score)
        failed_supporting = sorted(
            [g for g in failed_groups if not g["required"]],
            key=lambda g: (-g["weight"], g["_order"]),
        )
        supporting_to_show: list[dict] = []
        if not failed_required_groups and not reason_accepted:
            failure_reasons.append("insufficient_supporting_evidence")
            supporting_to_show = failed_supporting[:3]
        elif failed_required_groups:
            potential_score = score + sum(g["weight"] for g in failed_required_groups)
            if potential_score < minimum_score:
                preferred = [
                    g for g in failed_supporting
                    if g["id"] not in accused_context_group_ids
                ]
                supporting_to_show = (preferred or failed_supporting)[:2]

        for g in supporting_to_show:
            matched_set = set(g["matched_edge_ids"])
            missing_eids = [eid for eid in g["required_edge_ids"] if eid not in matched_set]
            missing_points.append({
                "importance": "supporting",
                "group_id": g["id"],
                "detail": g["description"],
                "matched_facts": [
                    _describe_edge(eid, loader.nodes, loader.edges)
                    for eid in g["matched_edge_ids"]
                ],
                "missing_facts": [
                    _describe_edge(eid, loader.nodes, loader.edges)
                    for eid in missing_eids
                ],
                "undiscovered_items": _undiscovered_items_for_edges(
                    missing_eids, loader.nodes, loader.edges, found_item_ids
                ),
            })

        summary = _build_failure_summary(
            accused_name=accused_name,
            accused_correct=accused_correct,
            reason_accepted=reason_accepted,
            failed_required_groups=failed_required_groups,
            has_red_herring=bool(red_herring_hits),
            has_contradiction=bool(contradicted_edge_ids),
        )

        feedback = {
            "failure_reasons": failure_reasons,
            "summary": summary,
            "passed_points": passed_points,
            "wrong_points": wrong_points,
            "missing_points": missing_points,
        }

    return {
        "accused_correct": accused_correct,
        "reason_accepted": reason_accepted,
        "won": won,
        "score": score,
        "minimum_score": minimum_score,
        "mentioned_edge_ids": sorted(mentioned_edge_ids),
        "mentioned_edges": extraction.get("mentioned_edges", []),
        "weak_mentioned_edges": weak_mentioned_edges,
        "contradicted_edge_ids": contradicted_edge_ids,
        "contradicted_edges": extraction.get("contradicted_edges", []),
        "red_herring_edge_ids": red_herring_hits,
        "claims": extraction.get("claims", []),
        "confidence_threshold": extraction.get("confidence_threshold"),
        "extraction_error": extraction_error,
        "passed_groups": _strip_internal_group_fields(passed_groups),
        "failed_groups": _strip_internal_group_fields(failed_groups),
        "failed_required_groups": _strip_internal_group_fields(failed_required_groups),
        "feedback": feedback,
    }


def build_continuing_feedback(evaluation: dict, reason_text: str, accused_name: str) -> dict:
    """Limit feedback during play to the player's own claims and general guidance."""
    feedback = evaluation["feedback"]
    if evaluation.get("extraction_error") is not None:
        return dict(feedback)

    def player_quote(value: str) -> str:
        quote = (value or "").strip()
        # Only repeat a literal excerpt of the submitted text. The extractor
        # sees the solution graph and may otherwise quote an undisclosed fact.
        return quote if len(quote) >= 2 and quote in reason_text else ""

    wrong_points = []
    for point in feedback["wrong_points"]:
        kind = point["type"]
        quote = player_quote(point.get("quote", ""))
        if kind == "wrong_culprit":
            detail = f"{accused_name} is not the murderer."
        elif kind == "contradiction":
            detail = (
                f"Your statement ('{quote}') contradicts the case facts."
                if quote else "Part of your reasoning contradicts the case facts."
            )
        elif kind == "red_herring":
            detail = (
                f"Your statement ('{quote}') does not establish who committed the murder."
                if quote else "Some of your reasoning relies on a misleading clue."
            )
        else:
            continue
        public_point = {"type": kind, "detail": detail}
        if public_point not in wrong_points:
            wrong_points.append(public_point)

    groups = evaluation["passed_groups"] + evaluation["failed_groups"]
    matched_ids = {eid for group in groups for eid in group["matched_edge_ids"]}
    contradicted_ids = {eid for group in groups for eid in group["contradicted_edge_ids"]}
    supported_ids = matched_ids - contradicted_ids - set(evaluation["red_herring_edge_ids"])
    matches = _best_match_by_edge(evaluation["mentioned_edges"])
    passed_points = []
    for edge_id in sorted(supported_ids):
        quote = player_quote(matches.get(edge_id, {}).get("quote", ""))
        if quote:
            point = {"detail": f"Your statement ('{quote}') contains a fact supported by the case."}
            if point not in passed_points:
                passed_points.append(point)
    if supported_ids and not passed_points:
        passed_points.append({"detail": "Your reasoning includes facts supported by the case."})

    # Keep the existing importance values so clients can merge or label the
    # two kinds of missing grounds without receiving names or graph IDs.
    missing_points = []
    importance_values = {point["importance"] for point in feedback["missing_points"]}
    if "required" in importance_values:
        missing_points.append({
            "importance": "required",
            "detail": "Decisive grounds needed to establish the case are insufficient in your reasoning.",
        })
    if "supporting" in importance_values:
        missing_points.append({
            "importance": "supporting",
            "detail": "Your reasoning needs additional supporting grounds.",
        })

    return {
        "failure_reasons": list(feedback["failure_reasons"]),
        "summary": "Your reasoning was rejected. Review the feedback and continue investigating.",
        "wrong_points": wrong_points,
        "passed_points": passed_points,
        "missing_points": missing_points,
    }


def evaluate_indictment(
    accused_node_id: str,
    reason_text: str,
    loader,
    found_item_ids: set[str] | None = None,
) -> dict:
    solution = loader.data.get("solution", {})
    proof_graph = solution.get("proof_graph", {})
    groups = proof_graph.get("groups", [])
    red_herring_edge_ids = list(solution.get("red_herring_edges", []))

    scoped_nodes, scoped_edges = _evaluation_subgraph(
        groups,
        red_herring_edge_ids,
        loader.nodes,
        loader.edges,
    )
    extraction = extract_reason_edges(
        reason_text,
        scoped_nodes,
        scoped_edges,
        display_names=loader.get_display_names_ja(),
    )
    return evaluate_indictment_from_extraction(
        accused_node_id=accused_node_id,
        extraction=extraction,
        loader=loader,
        found_item_ids=found_item_ids,
        reason_text=reason_text,
    )
