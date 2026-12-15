"""Regression checks for the immutable radio Release archive and its runner cache."""

import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

SCRIPT = Path(__file__).with_name("radio-library-release.py")
SPEC = importlib.util.spec_from_file_location("radio_release", SCRIPT)
release = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(release)


class RadioReleaseTest(unittest.TestCase):
    def test_missing_clip_rejected_even_when_all_scenes_present(self):
        clips = self.fixture_clips()
        with self.assertRaisesRegex(ValueError, "coverage"):
            release.library_files({"clips": clips[1:]})

    @staticmethod
    def fixture_clips():
        scenes = sorted(release.SCENES) * 4
        return [{"id": index, "scene": scene, "seconds": 15} for index, scene in enumerate(scenes, 1)]

    def test_round_trip_and_duplicate_release(self):
        with TemporaryDirectory() as temporary:
            root = Path(temporary)
            source = root / "library"
            source.mkdir()
            remote = root / "remote"
            remote.mkdir()
            clips = self.fixture_clips()
            (source / "manifest.json").write_text(json.dumps({"clips": clips}))
            for clip in clips:
                (source / f"{clip['id']}.mp4").write_bytes(bytes([clip["id"]]))
            run_command = subprocess.run
            downloads = []

            def github(command, **options):
                if command[0] != "gh":
                    return run_command(command, **options)

                if command[2] == "view":
                    exists = (remote / release.ARCHIVE).exists()
                    status = 0 if exists else 1
                    lookup = subprocess.CompletedProcess(command, status, "", "release not found")

                    return lookup

                if command[2] == "create":
                    self.assertIn("--draft", command)
                    for asset in command[4:6]:
                        shutil.copy(asset, remote)
                else:
                    asset = command[command.index("-p") + 1]
                    downloads.append(asset)
                    shutil.copy(remote / asset, command[-1])

            with patch.object(release.subprocess, "run", github):
                release.upload("owner/repo", source)
                with self.assertRaisesRegex(ValueError, "already exists"):
                    release.upload("owner/repo", source)
                for attempt in range(2):
                    library = release.restore("owner/repo", root / "runner", root / "archives")
                    restored_clip = (library / "1.mp4").read_bytes()
                    self.assertEqual(restored_clip, b"\x01")
                    self.assertEqual(downloads.count(release.ARCHIVE), 1)
                    if attempt == 0:
                        (library / "1.mp4").unlink()


if __name__ == "__main__":
    unittest.main()
