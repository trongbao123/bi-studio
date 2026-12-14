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
        result = review_frames(window, 30, 4, ["a", "b"], [{"luma": 50, "std": 20}] * 2, infer, {"words": []}, "[qc.chunk] {{count}}|{{step}}|{{t0}}|{{t1}}|{{narration}}|{{context}}")
        self.assertEqual(observed[0][0], ["a", "b"])
        self.assertIn("lời kể", observed[0][1])
        self.assertTrue(observed[0][1].startswith("[qc.chunk] 2|30|0|60|"))
        self.assertEqual(result["issues"][0]["at"], 30)
        self.assertEqual(result["issues"][0]["until"], 50)
        self.assertEqual(result["scores"]["technical"], 75)
        self.assertIsNone(result["scores"]["characterConsistency"])


class ConstrainedOutput(unittest.TestCase):
    """Qwen3-VL-2B trên CPU từng trả JSON hỏng/cụt ở 3/5 cụm (run 48947559483) — llama-server phải ép đúng schema."""

    def test_request_forces_json_schema(self):
        import cpu

        sent = {}

        class FakeResponse:
            status = 200

            def read(self, *args):
                return json.dumps({"choices": [{"message": {"content": "{}"}}]}).encode()

        class FakeConnection:
            def __init__(self, *args, **kwargs):
                pass

            def request(self, method, url, body, headers):
                sent.update(json.loads(body))

            def getresponse(self):
                return FakeResponse()

            def close(self):
                pass

        original = cpu.HTTPConnection
        cpu.HTTPConnection = FakeConnection
        try:
            with tempfile.TemporaryDirectory() as directory:
                frame = Path(directory) / "a.jpg"
                frame.write_bytes(b"jpg")
                cpu.review_chunk(1, [str(frame)], "prompt", ["Khung 1:"])
        finally:
            cpu.HTTPConnection = original
        schema = sent["response_format"]["json_schema"]["schema"]
        self.assertEqual(sent["response_format"]["type"], "json_schema")
        self.assertEqual(set(schema["required"]), {"has_people", "has_subtitles", "defects"})
        self.assertLessEqual(schema["properties"]["defects"]["maxItems"], 6)
        self.assertIn("maxLength", schema["properties"]["defects"]["items"]["properties"]["note"])


class BadChunkLog(unittest.TestCase):
    def test_bad_chunk_prints_raw_output(self):
        import contextlib
        import io
        from qc_scoring import review_frames

        stderr = io.StringIO()
        window = {"id": "w0", "from": 0, "to": 10, "context": "kênh", "cues": []}
        with contextlib.redirect_stderr(stderr), self.assertRaises(ValueError):
            review_frames(window, 5, 4, ["a"], [{"luma": 50, "std": 20}], lambda *args: "xin lỗi {cụt", {"words": []}, "[qc.chunk] {{count}}|{{step}}|{{t0}}|{{t1}}|{{narration}}|{{context}}")
        self.assertIn("MTS_VLM_BAD id=w0", stderr.getvalue())
        self.assertIn("xin lỗi", stderr.getvalue())
