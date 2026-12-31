"""Regression tests for information disclosed before and after case closure."""

import json
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from api import app


SCENARIO = Path(__file__).resolve().parents[1] / "scenarios" / "the_final_act.json"
REASON = "The door was locked from the inside. Julian stayed in the dressing room."


def extraction_for_failure():
    return {
        "mentioned_edge_ids": ["e37"],
        "mentioned_edges": [
            {"edge_id": "e37", "confidence": 1.0, "quote": "The door was locked from the inside."}
        ],
        "contradicted_edge_ids": ["e120"],
        "contradicted_edges": [
            {"edge_id": "e120", "confidence": 1.0, "quote": "Julian stayed in the dressing room."}
        ],
    }


class IndictmentFeedbackTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.client.__enter__()
        self.addCleanup(self.client.__exit__, None, None, None)
        response = self.client.post(
            "/select_scenario",
            json={"scenario_id": SCENARIO.stem, "max_indict_attempts": 3},
        )
        self.assertEqual(response.status_code, 200)

    def indict(self, extraction, suspect="n_julian", reason=REASON, lang="en"):
        with patch("modules.indictment_evaluator.extract_reason_edges", return_value=extraction):
            response = self.client.post(
                "/indict",
                json={"suspect_id": suspect, "reason": reason, "lang": lang},
            )
        self.assertEqual(response.status_code, 200)
        return response.json()

    def test_failure_discloses_details_only_after_last_attempt(self):
        for remaining in (2, 1):
            result = self.indict(extraction_for_failure())
            self.assertEqual(result["game_status"], "playing")
            self.assertEqual(result["remaining_attempts"], remaining)
            feedback = result["feedback"]
            self.assertEqual(len(feedback["wrong_points"]), 2)
            self.assertIn("Julian stayed in the dressing room.", feedback["wrong_points"][1]["detail"])
            self.assertIn("The door was locked from the inside.", feedback["passed_points"][0]["detail"])
            self.assertEqual(feedback["missing_points"][0]["importance"], "required")
            payload = json.dumps(result).lower()
            for private_text in ("elena", "silver compact", "ventilation shaft", "compact_link",
                                 "group_id", "edge_id", "missing_facts", "undiscovered_items",
                                 "solution_explanation"):
                self.assertNotIn(private_text, payload)

        result = self.indict(extraction_for_failure())
        self.assertEqual(result["game_status"], "lost")
        self.assertEqual(result["remaining_attempts"], 0)
        feedback = result["feedback"]
        self.assertIn("Elena", feedback["solution_explanation"])
        self.assertTrue(any(
            "Silver Compact Mirror" in point.get("undiscovered_items", [])
            for point in feedback["missing_points"]
        ))
        self.assertTrue(any(point.get("missing_facts") for point in feedback["missing_points"]))

    def test_extractor_quote_must_come_from_player(self):
        extraction = extraction_for_failure()
        extraction["mentioned_edges"][0]["quote"] = "The silver compact belongs to Elena."
        result = self.indict(extraction)
        self.assertEqual(result["game_status"], "playing")
        self.assertTrue(result["feedback"]["passed_points"])
        self.assertNotIn("Elena", json.dumps(result))

    def test_correct_suspect_and_sufficient_reason_can_still_win(self):
        result = self.indict(
            {"mentioned_edge_ids": ["e6", "e13", "e37"]},
            suspect="n_elena",
            reason="The silver compact belongs to Elena and was found in the shaft. The door was locked from the inside.",
        )
        self.assertTrue(result["won"])
        self.assertEqual(result["game_status"], "won")
        self.assertIn("Elena", result["feedback"]["solution_explanation"])

    def test_extraction_error_does_not_consume_attempt(self):
        result = self.indict({"llm_error": "invalid JSON"})
        self.assertEqual(result["game_status"], "playing")
        self.assertEqual(result["remaining_attempts"], 3)
        self.assertEqual(result["feedback"]["failure_reasons"], ["extraction_error"])
        self.assertNotIn("solution_explanation", result["feedback"])

    def test_correct_suspect_with_insufficient_reason_gets_general_guidance(self):
        extraction = {"mentioned_edge_ids": ["e6", "e13"]}
        result = self.indict(extraction, suspect="n_elena")
        self.assertEqual(result["game_status"], "playing")
        self.assertFalse(result["won"])
        feedback = result["feedback"]
        self.assertEqual([point["importance"] for point in feedback["missing_points"]], ["supporting"])
        self.assertNotIn("ventilation", json.dumps(feedback).lower())
        self.assertNotIn("right suspect", feedback["summary"].lower())
        self.indict(extraction, suspect="n_elena")
        defeat = self.indict(extraction, suspect="n_elena")
        self.assertEqual(defeat["game_status"], "lost")
        self.assertTrue(any(
            point["importance"] == "supporting" and point.get("missing_facts")
            for point in defeat["feedback"]["missing_points"]
        ))

    def test_japanese_translation_receives_only_public_feedback_during_play(self):
        quote = "ドアは内側から施錠されていた。"
        extraction = {
            "mentioned_edge_ids": ["e37"],
            "mentioned_edges": [{"edge_id": "e37", "confidence": 1.0, "quote": quote}],
        }
        with patch("game_session.translate_display_texts", side_effect=lambda texts, display_names: texts) as translate:
            result = self.indict(extraction, reason=quote, lang="ja")
        self.assertEqual(result["game_status"], "playing")
        self.assertIn(quote, result["feedback"]["passed_points"][0]["detail"])
        for call in translate.call_args_list:
            texts = " ".join(call.args[0]).lower()
            self.assertNotIn("silver compact", texts)
            self.assertNotIn("elena", texts)


if __name__ == "__main__":
    unittest.main()
