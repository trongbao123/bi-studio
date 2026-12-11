import json
import tempfile
import unittest
from pathlib import Path

from cpu import review_windows


class WindowCheckpoint(unittest.TestCase):
    def test_deadline_keeps_only_completed_windows(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "results.json"

            def review(window):
                if window["id"] == "w1":
                    raise TimeoutError("budget")
                return {"scores": {"technical": 90}, "issues": []}

            with self.assertRaises(TimeoutError):
                review_windows([{"id": "w0"}, {"id": "w1"}], output, review)
            result = json.loads(output.read_text())
            self.assertEqual(result["engine"], "cpu")
            self.assertEqual([window["id"] for window in result["windows"]], ["w0"])
