import importlib.util
import os
import sys
import tempfile
import unittest
from unittest.mock import patch

HERE = os.path.dirname(__file__)
sys.path.insert(0, HERE)
spec = importlib.util.spec_from_file_location("music_cpu", os.path.join(HERE, "cpu.py"))
cpu = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cpu)


class CpuDtypeTests(unittest.TestCase):
    def test_default_is_bfloat16_because_float32_does_not_fit_16gb(self):
        with patch.dict(os.environ, {}, clear=True):
            self.assertEqual(cpu.cpu_dtype(), "bfloat16")

    def test_float32_only_by_explicit_opt_in(self):
        with patch.dict(os.environ, {"MUSIC_CPU_DTYPE": "float32"}):
            self.assertEqual(cpu.cpu_dtype(), "float32")
        with patch.dict(os.environ, {"MUSIC_CPU_DTYPE": "float16"}):
            self.assertEqual(cpu.cpu_dtype(), "bfloat16")


class CpuBudgetTests(unittest.TestCase):
    def test_exhausted_deadline_starts_no_track(self):
        with patch.object(cpu.time, "time", return_value=100), patch.object(cpu.music, "run_item") as generate:
            cpu.run_jobs(None, {"deadline_epoch": 100, "items": [{"key": "a"}]})
            generate.assert_not_called()

    def test_track_not_started_when_it_cannot_finish_before_deadline(self):
        clock = iter([0, 0, 600, 600, 700])
        with patch.object(cpu.time, "time", side_effect=lambda: next(clock)), patch.object(cpu.music, "run_item", return_value={"ok": True}) as generate, patch.object(cpu.os, "replace"):
            cpu.run_jobs(None, {"deadline_epoch": 1100, "items": [{"key": "a"}, {"key": "b"}]})
            self.assertEqual(generate.call_count, 1)

    def test_failed_track_never_promoted(self):
        with patch.object(cpu.time, "time", return_value=1), patch.object(cpu.music, "run_item", return_value={"ok": False}), patch.object(cpu.os, "replace") as promote:
            cpu.run_jobs(None, {"deadline_epoch": 30, "items": [{"key": "a"}]})
            promote.assert_not_called()

    def test_completed_track_retained_and_stops_after_error(self):
        with patch.object(cpu.time, "time", return_value=1), patch.object(cpu.music, "run_item", side_effect=[{"ok": True}, {"ok": False}]) as generate, patch.object(cpu.os, "replace") as promote:
            cpu.run_jobs(None, {"deadline_epoch": 30, "items": [{"key": "a"}, {"key": "b"}, {"key": "c"}]})
            self.assertEqual(generate.call_count, 2)
            promote.assert_called_once()
            self.assertTrue(promote.call_args.args[0].endswith("music-a.partial.wav"))
            self.assertTrue(promote.call_args.args[1].endswith("music-a.wav"))


if __name__ == "__main__":
    unittest.main()
