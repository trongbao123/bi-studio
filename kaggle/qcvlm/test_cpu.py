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


class SharedReview(unittest.TestCase):
    def test_prompt_scores_and_relative_time_are_shared(self):
        from qc_scoring import review_frames

        observed = []

        def infer(paths, prompt, labels):
            observed.append((paths, prompt, labels))
            return json.dumps({"has_people": False, "has_subtitles": False, "defects": [
                {"criterion": "technical", "severity": "major", "first_frame": 2, "last_frame": 2,
                 "note": "Khung méo", "suggestion": "Đổi ảnh"}]})

        window = {"id": "w2", "from": 600, "to": 650, "context": "kênh",
                  "cues": [{"start": 2, "end": 5, "text": "lời kể"}]}
        result = review_frames(window, 30, 4, ["a", "b"], [{"luma": 50, "std": 20}] * 2, infer, {"words": []})
        self.assertEqual(observed[0][0], ["a", "b"])
        self.assertIn("lời kể", observed[0][1])
        self.assertIn("cách nhau 30 giây", observed[0][1])
        self.assertEqual(result["issues"][0]["at"], 30)
        self.assertEqual(result["issues"][0]["until"], 50)
        self.assertEqual(result["scores"]["technical"], 75)
        self.assertIsNone(result["scores"]["characterConsistency"])
