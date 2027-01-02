"""
GameSession — single source of truth for one game instance.

The API / HTTP layer calls these methods only.
No CLI, no HTTP concerns here — pure game logic.
"""

from copy import deepcopy
from dataclasses import dataclass, field
from typing import Generator

from modules.i18n import set_lang
from modules.indictment_evaluator import build_continuing_feedback, evaluate_indictment
from modules.scenario_loader import ScenarioLoader
from modules.location_tracker import LocationTracker
from modules.translator import translate_display_text, translate_display_texts
from suspect_agents.suspect_agent_kg_verbatim import SuspectAgentKGVerbatim


MIN_INDICT_ATTEMPTS = 1
MAX_INDICT_ATTEMPTS = 3
DEFAULT_INDICT_ATTEMPTS = 3


def validate_max_indict_attempts(value: int) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise ValueError("max_indict_attempts must be an integer between 1 and 3.")
    if not (MIN_INDICT_ATTEMPTS <= value <= MAX_INDICT_ATTEMPTS):
        raise ValueError(
            f"max_indict_attempts must be between {MIN_INDICT_ATTEMPTS} and {MAX_INDICT_ATTEMPTS}."
        )
    return value


# ── Data shapes returned to the caller ───────────────────────────────

@dataclass
class SuspectInfo:
    id:   str
    name: str


@dataclass
class LocationInfo:
    id:       str
    name:     str
    examined: bool
    is_new:   bool          # True on first unlock
    item_ids: list[str]     # full item catalog for this location


@dataclass
class ItemInfo:
    id:          str
    name:        str
    description: str


@dataclass
class ExamineResult:
    description:        str
    newly_found:        list[ItemInfo]
    already_found:      list[ItemInfo]
    unlocked_location:  str | None      # location id, or None


@dataclass
class ItemDetail:
    name:               str
    description:        str
    significance:       str
    unlocked_location:  str | None


@dataclass
class IndictResult:
    correct:            bool
    accused_name:       str
    reason_accepted:    bool
    won:                bool
    message:            str
    evaluation:         dict
    game_status:        str
    attempts_used:      int
    max_attempts:       int
    remaining_attempts: int
    feedback:           dict


@dataclass
class GameState:
    current_suspect_id:   str | None
    suspects:             list[SuspectInfo]
    available_locations:  list[LocationInfo]
    found_items:          list[ItemInfo]
    turn:                 int
    max_indict_attempts:  int
    indict_attempts_used: int
    remaining_attempts:   int
    game_status:          str


# ── GameSession ───────────────────────────────────────────────────────

class GameSession:
    def __init__(
        self,
        scenario_path: str,
        language: str = "en",
        max_indict_attempts: int = DEFAULT_INDICT_ATTEMPTS,
    ):
        set_lang(language)
        self.language = language
        self.max_indict_attempts = validate_max_indict_attempts(max_indict_attempts)
        self.indict_attempts_used = 0
        self.game_status = "playing"

        self.loader  = ScenarioLoader(scenario_path)
        self.tracker = LocationTracker(self.loader)

        self.agents: dict[str, SuspectAgentKGVerbatim] = {
            node_id: SuspectAgentKGVerbatim(self.loader, node_id)
            for node_id in self.loader.get_all_suspect_node_ids()
        }

        self.current_suspect_id: str | None = None
        self.turn = 0
        self._new_location_ids: set[str] = set()
        self._translation_cache: dict[str, str] = {}

    @property
    def remaining_indict_attempts(self) -> int:
        return max(0, self.max_indict_attempts - self.indict_attempts_used)

    def set_max_indict_attempts(self, max_indict_attempts: int) -> int:
        validated = validate_max_indict_attempts(max_indict_attempts)
        if self.indict_attempts_used > 0 or self.game_status != "playing":
            raise RuntimeError("Cannot change max_indict_attempts after an indictment has been submitted.")
        self.max_indict_attempts = validated
        return self.max_indict_attempts

    # ── Briefing ──────────────────────────────────────────────────────

    def get_briefing(self) -> dict:
        """Return case overview for the opening screen."""
        md = self.loader.get_murder_details()
        return {
            "title":    self._display_text(self.loader.get_title()),
            "setting":  self._display_text(self.loader.get_setting()),
            "victim":   self._display_text(md.get("public_summary", md.get("summary", ""))),
            "time_of_murder": self._display_text(md.get("time_of_murder", "")),
            "time_discovered": self._display_text(md.get("time_discovered", "")),
            "weapon":   self._display_text(md.get("weapon", "")),
            "scene":    self._display_text(md.get("setting", "")),
            "suspects": [self._suspect_info(nid) for nid in self.agents],
        }

    # ── Suspect management ────────────────────────────────────────────

    def switch_suspect(self, suspect_id: str) -> SuspectInfo:
        if suspect_id not in self.agents:
            raise ValueError(f"Unknown suspect: {suspect_id}")
        self.current_suspect_id = suspect_id
        return self._suspect_info(suspect_id)

    # ── Interrogation ─────────────────────────────────────────────────

    def ask(self, text: str) -> str:
        """
        Send a question to the current suspect and return the full response.
        Use ask_stream() for token-by-token streaming.
        """
        agent = self._current_agent()
        self.turn += 1
        response = agent.get_suspect_response(text)
        self._new_location_ids = set(self._unlock_locations(agent))
        return response

    def ask_stream(self, text: str) -> Generator[str, None, None]:
        """
        Streaming version of ask(). Yields text chunks as they are generated.
        The final chunk is always an empty string signalling completion.
        Requires llm_client to support streaming (not yet implemented).
        """
        # TODO: implement streaming in llm_client.py
        # For now, fall back to a single yield of the full response.
        yield self.ask(text)
        yield ""

    # ── Examine ───────────────────────────────────────────────────────

    def get_examine_options(self) -> dict:
        """Return currently available locations and found items."""
        locations = [
            LocationInfo(
                id=loc_id,
                name=self._display_node_name(loc_id),
                examined=self.tracker.is_examined(loc_id),
                is_new=loc_id in self._new_location_ids,
                item_ids=self.tracker.get_catalog_items(loc_id),
            )
            for loc_id in self.tracker.get_available_locations()
        ]
        items = [
            ItemInfo(
                id=item_id,
                name=self._display_node_name(item_id),
                description=self._display_text(
                    self.loader.nodes[item_id]["properties"].get("description", "")
                ),
            )
            for item_id in self.tracker.get_found_items()
        ]
        return {"locations": locations, "items": items}

    def examine_location(self, location_id: str, preview: bool = False) -> ExamineResult:
        if not preview:
            self._new_location_ids = set()
        result = self.tracker.examine_location(location_id, preview=preview)
        return ExamineResult(
            description=self._display_text(result["description"]),
            newly_found=[self._item_info(i) for i in result["newly_found"]],
            already_found=[self._item_info(i) for i in result["already_found"]],
            unlocked_location=None,
        )

    def find_item(self, location_id: str, item_id: str) -> None:
        self.tracker.find_item(location_id, item_id)

    def examine_item(self, item_id: str) -> ItemDetail:
        result = self.tracker.examine_item(item_id)
        self._new_location_ids = (
            {result["unlocked_location"]} if result["unlocked_location"] else set()
        )
        return ItemDetail(
            name=self._display_node_name(item_id),
            description=self._display_text(result["description"]),
            significance=self._display_text(result["significance"]),
            unlocked_location=result["unlocked_location"],
        )

    # ── Indict ────────────────────────────────────────────────────────

    def indict(self, suspect_id: str, reason: str) -> IndictResult:
        if suspect_id not in self.agents:
            raise ValueError(f"Unknown suspect: {suspect_id}")
        if self.game_status != "playing":
            raise RuntimeError(f"Game has already ended ({self.game_status}).")

        solution = self.loader.data.get("solution", {})
        evaluation = evaluate_indictment(
            suspect_id,
            reason,
            self.loader,
            found_item_ids=set(self.tracker.found_items),
        )
        correct = evaluation["accused_correct"]
        reason_accepted = evaluation["reason_accepted"]
        won = evaluation["won"]
        extraction_error = evaluation.get("extraction_error")

        if extraction_error is None:
            self.indict_attempts_used += 1
            if won:
                self.game_status = "won"
            elif self.indict_attempts_used >= self.max_indict_attempts:
                self.game_status = "lost"
            else:
                self.game_status = "playing"

        if self.game_status in ("won", "lost"):
            raw_feedback = deepcopy(evaluation.get("feedback", {}))
            raw_feedback["solution_explanation"] = solution.get("explanation", "")
        else:
            raw_feedback = build_continuing_feedback(
                evaluation, reason, self.loader.get_node_name(suspect_id)
            )

        if won:
            raw_message = solution.get("explanation", "Correct.")
        else:
            raw_message = raw_feedback.get("summary", "Your reasoning was rejected.")

        message, feedback = self._localize_indict_output(raw_message, raw_feedback)

        return IndictResult(
            correct=correct,
            accused_name=self._display_node_name(suspect_id),
            reason_accepted=reason_accepted,
            won=won,
            message=message,
            evaluation=evaluation,
            game_status=self.game_status,
            attempts_used=self.indict_attempts_used,
            max_attempts=self.max_indict_attempts,
            remaining_attempts=self.remaining_indict_attempts,
            feedback=feedback,
        )

    # ── State snapshot ────────────────────────────────────────────────

    def get_state(self) -> GameState:
        options = self.get_examine_options()
        return GameState(
            current_suspect_id=self.current_suspect_id,
            suspects=[self._suspect_info(nid) for nid in self.agents],
            available_locations=options["locations"],
            found_items=options["items"],
            turn=self.turn,
            max_indict_attempts=self.max_indict_attempts,
            indict_attempts_used=self.indict_attempts_used,
            remaining_attempts=self.remaining_indict_attempts,
            game_status=self.game_status,
        )

    # ── Internal helpers ──────────────────────────────────────────────

    def _current_agent(self) -> SuspectAgentKGVerbatim:
        if self.current_suspect_id is None:
            raise RuntimeError("No suspect selected. Call switch_suspect() first.")
        return self.agents[self.current_suspect_id]

    def _unlock_locations(self, agent: SuspectAgentKGVerbatim) -> list:
        return self.tracker.unlock_from_testimony(agent.last_used_edge_ids, agent.node_id)

    def _suspect_info(self, node_id: str) -> SuspectInfo:
        return SuspectInfo(
            id=node_id,
            name=self._display_node_name(node_id),
        )

    def _item_info(self, item_id: str) -> ItemInfo:
        props = self.loader.nodes[item_id]["properties"]
        return ItemInfo(
            id=item_id,
            name=self._display_node_name(item_id),
            description=self._display_text(props.get("description", "")),
        )

    def _display_node_name(self, node_id: str) -> str:
        name = self.loader.get_node_name(node_id)
        if self.language != "ja":
            return name
        return self.loader.get_display_names_ja().get(name, name)

    def _display_text(self, text: str) -> str:
        if self.language != "ja" or not text:
            return text

        if text not in self._translation_cache:
            self._translation_cache[text] = translate_display_text(
                text,
                self.loader.get_display_names_ja(),
            )
        return self._translation_cache[text]

    def _display_texts_batch(self, texts: list[str]) -> dict[str, str]:
        """Translate a collection of unique strings in one batch call, reusing cache."""
        if self.language != "ja":
            return {t: t for t in texts}

        unique = []
        seen = set()
        for t in texts:
            if t and t not in seen:
                seen.add(t)
                unique.append(t)

        missing = [t for t in unique if t not in self._translation_cache]
        if missing:
            translated = translate_display_texts(
                missing,
                self.loader.get_display_names_ja(),
            )
            for src, dst in zip(missing, translated):
                self._translation_cache[src] = dst

        return {t: self._translation_cache.get(t, t) for t in unique}

    def _localize_indict_output(self, message: str, feedback: dict) -> tuple[str, dict]:
        if self.language != "ja":
            return message, feedback

        display_names = self.loader.get_display_names_ja()
        to_translate: list[str] = []

        def collect(value: str | None) -> None:
            if isinstance(value, str) and value:
                to_translate.append(value)

        collect(message)
        collect(feedback.get("summary"))
        collect(feedback.get("solution_explanation"))

        for pt in feedback.get("passed_points", []):
            collect(pt.get("detail"))

        for wp in feedback.get("wrong_points", []):
            collect(wp.get("detail"))
            collect(wp.get("fact"))
            collect(wp.get("claim"))

        for mp in feedback.get("missing_points", []):
            collect(mp.get("detail"))
            for f in mp.get("matched_facts", []):
                collect(f)
            for f in mp.get("missing_facts", []):
                collect(f)
            for wm in mp.get("weak_mentions", []):
                collect(wm.get("fact"))

        tr = self._display_texts_batch(to_translate)

        def lookup(value: str | None) -> str:
            if not value:
                return ""
            return tr.get(value, value)

        localized_message = lookup(message)
        if feedback.get("summary"):
            feedback["summary"] = lookup(feedback["summary"])
        if "solution_explanation" in feedback:
            feedback["solution_explanation"] = lookup(feedback["solution_explanation"])

        for pt in feedback.get("passed_points", []):
            if pt.get("detail"):
                pt["detail"] = lookup(pt["detail"])

        for wp in feedback.get("wrong_points", []):
            if wp.get("detail"):
                wp["detail"] = lookup(wp["detail"])
            if wp.get("fact"):
                wp["fact"] = lookup(wp["fact"])
            if wp.get("claim"):
                wp["claim"] = lookup(wp["claim"])

        for mp in feedback.get("missing_points", []):
            if mp.get("detail"):
                mp["detail"] = lookup(mp["detail"])
            if "matched_facts" in mp:
                mp["matched_facts"] = [lookup(f) for f in mp["matched_facts"]]
            if "missing_facts" in mp:
                mp["missing_facts"] = [lookup(f) for f in mp["missing_facts"]]
            for wm in mp.get("weak_mentions", []):
                if wm.get("fact"):
                    wm["fact"] = lookup(wm["fact"])
            if "undiscovered_items" in mp:
                mp["undiscovered_items"] = [
                    display_names.get(name, name) for name in mp["undiscovered_items"]
                ]

        return localized_message, feedback
