"""Upload a fixed radio library or restore its authenticated Release assets."""

import argparse
from collections import Counter
from contextlib import contextmanager
import fcntl
import hashlib
import json
import os
import re
from pathlib import Path
import secrets
import shutil
import subprocess
import tempfile
from urllib.parse import urlparse
from zipfile import ZipFile

TAG = "radio-backgrounds-v1"
ARCHIVE = "radio-backgrounds.enc"
KEY_FILE = "radio-backgrounds.key"
SCENES = {"village", "rice", "market", "night", "rain", "hospital", "river", "house", "kitchen", "temple"}


def library_files(manifest, *, includes_imports=False):
    clips = manifest["clips"]
    fixed = clips[:len(SCENES) * 4] if includes_imports else clips
    coverage = Counter(clip["scene"] for clip in fixed)
    expected = dict.fromkeys(SCENES, 4)
    if coverage != expected:
        raise ValueError("Incomplete radio library scene coverage")

    names = []
    for clip in clips:
        clip_id = clip["id"]
        valid_id = type(clip_id) is int and clip_id > 0
        valid_duration = 15 <= clip["seconds"] <= 30.1
        if not (valid_id and valid_duration):
            raise ValueError("Invalid radio clip ID or duration")

        names.append(f"{clip_id}.mp4")
    if len(set(names)) != len(names):
        raise ValueError("Duplicate radio clip ID")

    return ["manifest.json", *names]


def complete(library):
    try:
        manifest_text = (library / "manifest.json").read_text()
        manifest = json.loads(manifest_text)
        names = library_files(manifest, includes_imports=True)
        for name in names:
            file = library / name
            if not file.is_file() or file.stat().st_size == 0:
                return False

        return True
    except (OSError, KeyError, TypeError, ValueError):
        return False


def checksum(file):
    digest = hashlib.sha256()
    with file.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)

    return digest.hexdigest()


def crypt(mode, key, source, target):
    subprocess.run(["openssl", "enc", mode, "-aes-256-cbc", "-pbkdf2", "-iter", "100000",
                    "-pass", f"file:{key}", "-in", source, "-out", target], check=True)


def download(repo, name, target):
    subprocess.run(["gh", "release", "download", TAG, "-R", repo, "-p", name, "-O", target], check=True)


@contextmanager
def locked_cache(cache):
    cache.mkdir(parents=True, exist_ok=True)
    with (cache / f"{TAG}.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        yield


def restore(repo, cache, archive_cache):
    library = cache / TAG
    with locked_cache(cache):
        if complete(library):
            return library

        archive_cache.mkdir(parents=True, exist_ok=True)
        encrypted = archive_cache / ARCHIVE
        with tempfile.TemporaryDirectory(dir=cache) as temporary:
            stage = Path(temporary)
            key = stage / KEY_FILE
            download(repo, KEY_FILE, key)
            expected = key.read_text().splitlines()[1]
            if not encrypted.is_file() or checksum(encrypted) != expected:
                with tempfile.TemporaryDirectory(dir=archive_cache) as incoming:
                    fresh = Path(incoming) / ARCHIVE
                    download(repo, ARCHIVE, fresh)
                    if checksum(fresh) != expected:
                        raise ValueError("Release archive checksum mismatch")

                    fresh.replace(encrypted)
            archive = stage / "library.zip"
            crypt("-d", key, encrypted, archive)
            ready = stage / "ready"
            ready.mkdir()
            with ZipFile(archive) as bundle:
                names = library_files(json.loads(bundle.read("manifest.json")))
                for name in names:
                    if bundle.getinfo(name).file_size == 0:
                        raise ValueError(f"Empty release member: {name}")

                    with bundle.open(name) as source, (ready / name).open("xb") as target:
                        shutil.copyfileobj(source, target)
            if library.exists():
                library.rename(stage / "previous")
            ready.rename(library)

    return library


def draft_asset_names(repo):
    result = subprocess.run(["gh", "release", "view", TAG, "-R", repo, "--json", "isDraft,databaseId"],
                            check=True, capture_output=True, text=True)
    release = json.loads(result.stdout)
    if not release["isDraft"]:
        raise ValueError("Radio imports require a draft release")

    endpoint = f"repos/{repo}/releases/{release['databaseId']}/assets?per_page=100"
    listing = subprocess.run(["gh", "api", "--paginate", endpoint, "--jq", ".[].name"],
                             check=True, capture_output=True, text=True)
    names = listing.stdout.splitlines()

    return names


def read_import(archive, clip_id, destination=None):
    name = f"{clip_id}.mp4"
    with ZipFile(archive) as bundle:
        manifest = json.loads(bundle.read("manifest.json"))
        clips = manifest["clips"]
        if len(clips) != 1 or clips[0].get("id") != clip_id:
            raise ValueError("Imported manifest has a different clip ID")

        clip = clips[0]
        page = urlparse(clip["pageURL"])
        source_matches = page.scheme == "https" and page.netloc == "pixabay.com" and page.path.endswith(f"-{clip_id}/")
        valid_metadata = source_matches and clip["scene"] in SCENES and 15 <= clip["seconds"] <= 30.1
        if not valid_metadata:
            raise ValueError("Invalid imported clip metadata")

        if bundle.getinfo(name).file_size == 0:
            raise ValueError("Empty imported video")

        if destination is not None:
            with bundle.open(name) as source, destination.open("xb") as target:
                shutil.copyfileobj(source, target)
        elif bundle.testzip() is not None:
            raise ValueError("Invalid imported archive checksum")

    return clip


def existing_import(repo, clip_id):
    name = f"radio-clip-{clip_id}.zip"
    if name not in draft_asset_names(repo):
        return None

    with tempfile.TemporaryDirectory() as temporary:
        archive = Path(temporary) / name
        download(repo, name, archive)
        clip = read_import(archive, clip_id)

    return clip


def publish_import(repo, library, clip):
    clip_id = clip["id"]
    existing = existing_import(repo, clip_id)
    if existing:
        return existing

    name = f"{clip_id}.mp4"
    with tempfile.TemporaryDirectory() as temporary:
        archive = Path(temporary) / f"radio-clip-{clip_id}.zip"
        with ZipFile(archive, "x") as bundle:
            bundle.write(library / name, name)
            bundle.writestr("manifest.json", json.dumps({"clips": [clip]}))
        published = read_import(archive, clip_id)

        subprocess.run(["gh", "release", "upload", TAG, archive, "-R", repo], check=True, stdout=subprocess.DEVNULL)

    return published


def restore_imports(repo, library):
    with locked_cache(library.parent), tempfile.TemporaryDirectory(dir=library) as temporary:
        stage = Path(temporary)
        manifest_path = library / "manifest.json"
        manifest = json.loads(manifest_path.read_text())
        present = {clip["id"] for clip in manifest["clips"]}
        added = []
        for name in draft_asset_names(repo):
            match = re.fullmatch(r"radio-clip-([1-9][0-9]*)\.zip", name)
            if not match:
                continue

            clip_id = int(match.group(1))
            if clip_id in present:
                continue

            archive = stage / name
            prepared = stage / f"{clip_id}.mp4"

            download(repo, name, archive)
            clip = read_import(archive, clip_id, prepared)

            prepared.replace(library / prepared.name)
            added.append(clip)
        if added:
            manifest["clips"].extend(added)
            staged_manifest = stage / "manifest.json"
            staged_manifest.write_text(json.dumps(manifest))
            staged_manifest.replace(manifest_path)


def upload(repo, library):
    text = (library / "manifest.json").read_text()
    manifest = json.loads(text)
    names = library_files(manifest)
    lookup = subprocess.run(["gh", "release", "view", TAG, "-R", repo, "--json", "tagName"],
                            capture_output=True, text=True)
    if lookup.returncode == 0:
        raise ValueError(f"Release {TAG} already exists in {repo}")

    if lookup.stderr.strip() != "release not found":
        raise RuntimeError(f"Cannot verify release availability in {repo}: {lookup.stderr.strip()}")

    with tempfile.TemporaryDirectory() as temporary:
        stage = Path(temporary)
        archive = stage / "library.zip"
        with ZipFile(archive, "w") as bundle:
            for name in names:
                source = library / name
                if source.stat().st_size == 0:
                    raise ValueError(f"Empty library file: {name}")

                bundle.write(source, name)
        key = stage / KEY_FILE
        key.write_text(secrets.token_hex(32) + "\n")
        encrypted = stage / ARCHIVE
        crypt("-e", key, archive, encrypted)
        with key.open("a") as stream:
            print(checksum(encrypted), file=stream)
        subprocess.run(["gh", "release", "create", TAG, str(encrypted), str(key), "-R", repo, "--draft",
                        "--title", TAG, "--notes", "Private runner assets. Keep this release in draft."], check=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["restore", "upload", "find-import", "publish-import"])
    parser.add_argument("--repo", default=os.environ.get("GITHUB_REPOSITORY"), required="GITHUB_REPOSITORY" not in os.environ)
    parser.add_argument("--library", type=Path)
    parser.add_argument("--clip-id", type=int)
    parser.add_argument("--cache", type=Path, default=Path.home() / ".cache" / "bi-studio" / "radio")
    parser.add_argument("--archive-cache", type=Path)
    args = parser.parse_args()
    if args.action == "restore":
        directory = restore(args.repo, args.cache, args.archive_cache or args.cache).resolve()
        if "GITHUB_ENV" in os.environ:
            with open(os.environ["GITHUB_ENV"], "a") as env:
                print(f"RADIO_LIBRARY_DIR={directory}", file=env)
        restore_imports(args.repo, directory)
        print(directory)
    elif args.action == "find-import" and args.clip_id:
        existing = existing_import(args.repo, args.clip_id)
        receipt = json.dumps(existing)

        print(receipt)
    elif args.action == "publish-import" and args.library:
        selected = (args.library / "clip.json").read_text()
        clip = json.loads(selected)
        published = publish_import(args.repo, args.library, clip)
        receipt = json.dumps(published)

        print(receipt)
    elif args.action == "upload" and args.library:
        upload(args.repo, args.library)
    else:
        parser.error("upload requires --library DIR")
