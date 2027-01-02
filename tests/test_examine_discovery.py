"""Loading a location ahead of time must not count as finding its items."""

import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from api import app


class ExamineDiscoveryTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.client.__enter__()
        self.addCleanup(self.client.__exit__, None, None, None)
        self.client.post("/select_scenario", json={"scenario_id": "the_final_act"})
        self.client.post("/reset", json={"max_indict_attempts": 1})

    def post(self, path, **params):
        return self.client.post(path, params={"lang": "en", **params})

    def state(self):
        data = self.client.get("/state", params={"lang": "en"}).json()
        examined = {loc["id"] for loc in data["available_locations"] if loc["examined"]}
        return {item["id"] for item in data["found_items"]}, examined

    def test_preview_shows_the_contents_without_finding_them(self):
        preview = self.post("/examine/location/n_dressing_room", preview=True).json()
        self.assertEqual(self.state(), (set(), set()))

        examined = self.post("/examine/location/n_dressing_room").json()
        self.assertEqual(preview, examined)
        self.assertEqual(
            self.state(),
            ({item["id"] for item in examined["newly_found"]}, {"n_dressing_room"}),
        )

    def test_finding_one_item_marks_only_that_item(self):
        self.post("/examine/location/n_dressing_room", preview=True)
        response = self.post("/examine/location/n_dressing_room/found/n_candlestick")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.state(), ({"n_candlestick"}, {"n_dressing_room"}))

    def test_an_item_cannot_be_found_in_another_location(self):
        response = self.post("/examine/location/n_dressing_room/found/n_silver_compact")
        self.assertEqual(response.status_code, 404)
        self.assertEqual(self.state(), (set(), set()))

    def defeat(self):
        extraction = {"mentioned_edge_ids": [], "mentioned_edges": [],
                      "contradicted_edge_ids": [], "contradicted_edges": []}
        with patch("modules.indictment_evaluator.extract_reason_edges", return_value=extraction):
            result = self.client.post(
                "/indict", json={"suspect_id": "n_leo", "reason": "x", "lang": "en"}
            ).json()
        self.assertEqual(result["game_status"], "lost")
        return {
            name
            for point in result["feedback"]["missing_points"]
            for name in point.get("undiscovered_items", [])
        }

    def test_a_previewed_item_is_still_reported_as_undiscovered(self):
        self.post("/examine/location/n_vent_shaft", preview=True)
        self.assertIn("Silver Compact Mirror", self.defeat())

    def test_a_found_item_is_not_reported_as_undiscovered(self):
        self.post("/examine/location/n_vent_shaft/found/n_silver_compact")
        self.assertNotIn("Silver Compact Mirror", self.defeat())


if __name__ == "__main__":
    unittest.main()
