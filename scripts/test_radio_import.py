"""Regression checks for the immutable radio Release archive and its runner cache."""

import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from zipfile import ZipFile

SCRIPT = Path(__file__).with_name("radio-library-release.py")
SPEC = importlib.util.spec_from_file_location("radio_release", SCRIPT)
release = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(release)


class RadioReleaseTest(unittest.TestCase):
    @staticmethod
    def fixture_clips():
        scenes = sorted(release.SCENES) * 4
        return [{"id": index, "scene": scene, "seconds": 15} for index, scene in enumerate(scenes, 1)]

    def test_import_survives_retry_and_becomes_available_to_render(self):
        with TemporaryDirectory() as temporary:
            root = Path(temporary)
            library = root / "library"
            library.mkdir()
            imported = {"id": 752, "scene": "river", "seconds": 20,
                        "pageURL": "https://pixabay.com/videos/river-752/"}

            (root / "752.mp4").write_bytes(b"normalized")
            original = self.fixture_clips()
            (library / "manifest.json").write_text(json.dumps({"clips": original}))
            remote = root / "remote"
            remote.mkdir()

            def assets(repo):
                names = [entry.name for entry in remote.iterdir()]

                return names

            def transfer(command, **options):
                if command[2] == "upload":
                    self.assertNotIn("--clobber", command)
                    shutil.copy(command[4], remote)
                else:
                    asset = command[command.index("-p") + 1]
                    shutil.copy(remote / asset, command[-1])

                result = subprocess.CompletedProcess(command, 0)

                return result

            with patch.object(release, "draft_asset_names", assets), patch.object(release.subprocess, "run", transfer):
                first_publication = release.publish_import("owner/repo", root, imported)
                retried_publication = release.publish_import("owner/repo", root, imported)

                self.assertEqual(first_publication, imported)
                self.assertEqual(retried_publication, imported)
                for _ in range(2):
                    release.restore_imports("owner/repo", library)
                restored = (library / "752.mp4").read_bytes()
                manifest_text = (library / "manifest.json").read_text()
                manifest = json.loads(manifest_text)

                self.assertEqual(restored, b"normalized")
                self.assertEqual(manifest["clips"], [*original, imported])

    def test_import_rejects_manifest_identity_mismatch(self):
        with TemporaryDirectory() as temporary:
            archive = Path(temporary) / "radio-clip-752.zip"
            with ZipFile(archive, "w") as bundle:
                bundle.writestr("manifest.json", json.dumps({"clips": [{"id": 7, "scene": "river", "seconds": 20}]}))
                bundle.writestr("7.mp4", b"wrong clip")
            with self.assertRaises(ValueError):
                release.read_import(archive, 752)

    def test_public_release_rejected_before_upload(self):
        result = subprocess.CompletedProcess([], 0, '{"isDraft":false,"assets":[]}', "")
        with patch.object(release.subprocess, "run", return_value=result):
            with self.assertRaisesRegex(ValueError, "draft"):
                release.draft_asset_names("owner/repo")


if __name__ == "__main__":
    unittest.main()
