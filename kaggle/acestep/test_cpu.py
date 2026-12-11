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


class CpuBudgetTests(unittest.TestCase):
    def test_cache_readiness_marks_complete_snapshot_and_actions_environment(self):
        with tempfile.TemporaryDirectory() as directory:
            env_file = os.path.join(directory, "actions-env")
            with patch.dict(os.environ, {"HF_HOME": directory, "GITHUB_ENV": env_file}):
                cpu.mark_assets_ready()
            with open(os.path.join(directory, "model-ready"), encoding="utf-8") as marker:
                self.assertEqual(marker.read(), cpu.MODEL_REVISION)
            with open(env_file, encoding="utf-8") as env:
                self.assertEqual(env.read(), "MUSIC_CPU_ASSETS_READY=true\n")

    def test_exhausted_budget_starts_no_track(self):
        with patch.object(cpu.time, "monotonic", return_value=30), patch.object(cpu.music, "run_item") as generate:
            cpu.run_jobs(None, {"budget_seconds": 30, "items": [{"key": "a"}]}, 0)
            generate.assert_not_called()

    def test_failed_track_never_promoted(self):
        with patch.object(cpu.time, "monotonic", return_value=1), patch.object(cpu.music, "run_item", return_value={"ok": False}), patch.object(cpu.os, "replace") as promote:
            cpu.run_jobs(None, {"budget_seconds": 30, "items": [{"key": "a"}]}, 0)
            promote.assert_not_called()

    def test_completed_track_retained_and_stops_after_error(self):
        with patch.object(cpu.time, "monotonic", return_value=1), patch.object(cpu.music, "run_item", side_effect=[{"ok": True}, {"ok": False}]) as generate, patch.object(cpu.os, "replace") as promote:
            cpu.run_jobs(None, {"budget_seconds": 30, "items": [{"key": "a"}, {"key": "b"}, {"key": "c"}]}, 0)
            self.assertEqual(generate.call_count, 2)
            promote.assert_called_once()
            self.assertTrue(promote.call_args.args[0].endswith("music-a.partial.wav"))
            self.assertTrue(promote.call_args.args[1].endswith("music-a.wav"))


if __name__ == "__main__":
    unittest.main()
