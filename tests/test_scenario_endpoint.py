"""GET /scenario must not give the solution away while the case is being played."""

import json
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

from api import app


SCENARIOS = Path(__file__).resolve().parents[1] / "scenarios"


class ScenarioEndpointTests(unittest.TestCase):
    def test_everything_but_the_solution_is_returned(self):
        with TestClient(app) as client:
            for name in ("the_final_act", "The_Four_Pillars_of_Murder"):
                with self.subTest(scenario=name):
                    client.post("/select_scenario", json={"scenario_id": name})
                    expected = json.loads((SCENARIOS / f"{name}.json").read_text(encoding="utf-8"))
                    self.assertIn("solution", expected)
                    del expected["solution"]
                    self.assertEqual(client.get("/scenario").json(), expected)


if __name__ == "__main__":
    unittest.main()
