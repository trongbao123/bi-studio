"""Test kernel ACE-Step không cần GPU/ACE-Step: pipeline giả. Chạy: python -m unittest discover -s kaggle/acestep -p test_run.py"""
import contextlib
import importlib.util
import io
import os
import re
import tempfile
import unittest

SPEC = importlib.util.spec_from_file_location("acestep_run", os.path.join(os.path.dirname(__file__), "run.py"))
run = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(run)

ITEM = {"key": "abc123", "channel": "chuyen-doi", "mood": "calm", "prompt": "soft piano", "seconds": 40}


class FakePipe:
    """Giả ACEStepPipeline: ghi file đúng save_path (hoặc không ghi, hoặc ghi rỗng, hoặc ném)."""

    def __init__(self, behavior="write"):
        self.behavior = behavior
        self.calls = []

    def __call__(self, **kwargs):
        self.calls.append(kwargs)
        if self.behavior == "raise":
            raise RuntimeError("hết VRAM")
        if self.behavior == "write":
            open(kwargs["save_path"], "wb").write(b"RIFF....WAVEdata")
        if self.behavior == "empty":
            open(kwargs["save_path"], "wb").close()
        return [kwargs["save_path"]]


class RunItemTest(unittest.TestCase):
    def setUp(self):
        self.work = tempfile.TemporaryDirectory()
        run.WORK = self.work.name

    def tearDown(self):
        self.work.cleanup()

    def run_item(self, behavior):
        pipe = FakePipe(behavior)
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            entry = run.run_item(pipe, ITEM, 0)
        return pipe, entry, out.getvalue()

    def test_package_pinned_to_commit(self):
        self.assertRegex(run.ACESTEP_PACKAGE, r"@[0-9a-f]{40}$")

    def test_ok_writes_music_key_wav_and_logs(self):
        pipe, entry, log = self.run_item("write")
        target = os.path.join(self.work.name, "music-abc123.wav")
        self.assertEqual(pipe.calls[0]["save_path"], target)  # save_path là FILE, không phải thư mục
        self.assertTrue(entry["ok"])
        self.assertRegex(log, r"MTS_MUSIC key=abc123 ok=1 sec=")

    def test_missing_file_is_logged_not_silent(self):
        _, entry, log = self.run_item("nothing")
        self.assertFalse(entry["ok"])
        self.assertIn("music-abc123.wav", entry["error"])
        self.assertRegex(log, r"MTS_MUSIC key=abc123 ok=0 sec=\S+ reason=")

    def test_empty_file_counts_as_missing(self):
        _, entry, log = self.run_item("empty")
        self.assertFalse(entry["ok"])
        self.assertRegex(log, r"ok=0")

    def test_exception_is_reported_with_reason(self):
        _, entry, log = self.run_item("raise")
        self.assertFalse(entry["ok"])
        self.assertIn("RuntimeError", entry["error"])
        self.assertRegex(log, r"ok=0 .*reason=.*RuntimeError")


if __name__ == "__main__":
    unittest.main()
