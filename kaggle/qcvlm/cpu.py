"""QC on a CPU runner. The parent limits the whole process group, including setup and ffmpeg."""
from __future__ import annotations

import base64
from contextlib import contextmanager
from http.client import HTTPConnection
import json
import os
from pathlib import Path
import signal
import socket
import subprocess
import sys
import tempfile
import time

import qc_scoring
from run import FRAME_WIDTH, MAX_NEW_TOKENS, frame_stats, transcribe_words

# Qwen3-VL-2B trên CPU từng trả JSON lệch khuôn hoặc cụt giữa chừng (ghi chú tiếng Việt tốn token, trần MAX_NEW_TOKENS)
# → 3/5 cụm hỏng, cả cửa sổ QC bị loại. Grammar của llama-server ép đúng khuôn; giới hạn số lỗi và độ dài để vừa trần token.
MAX_CHUNK_DEFECTS = 4
DEFECT_TEXT_LIMIT = 120
CHUNK_SCHEMA = {
    "type": "object",
    "properties": {
        "has_people": {"type": "boolean"},
        "has_subtitles": {"type": "boolean"},
        "defects": {
            "type": "array",
            "maxItems": MAX_CHUNK_DEFECTS,
            "items": {
                "type": "object",
                "properties": {
                    "criterion": {"type": "string", "enum": ["visualMatch", "characterConsistency", "technical", "subtitles", "pacing"]},
                    "severity": {"type": "string", "enum": ["major", "minor"]},
                    "first_frame": {"type": "integer"},
                    "last_frame": {"type": "integer"},
                    "note": {"type": "string", "maxLength": DEFECT_TEXT_LIMIT},
                    "suggestion": {"type": "string", "maxLength": DEFECT_TEXT_LIMIT},
                },
                "required": ["criterion", "severity", "first_frame", "last_frame", "note", "suggestion"],
            },
        },
    },
    "required": ["has_people", "has_subtitles", "defects"],
}


@contextmanager
def llama_server(binary: str, model: str, projector: str):
    with socket.socket() as available:
        available.bind(("127.0.0.1", 0))
        port = available.getsockname()[1]
    command = [binary, "--host", "127.0.0.1", "--port", str(port), "-m", model, "--mmproj", projector,
               "-ngl", "0", "--no-mmproj-offload", "-t", "4", "-np", "1", "-c", "8192"]
    with subprocess.Popen(command) as server:
        try:
            while server.poll() is None:
                health = HTTPConnection("127.0.0.1", port, timeout=2)
                try:
                    health.request("GET", "/health")
                    if health.getresponse().status == 200:
                        break
                except OSError:
                    pass
                finally:
                    health.close()
                time.sleep(0.5)
            else:
                raise RuntimeError(f"llama-server exited during startup ({server.returncode})")
            yield port
        finally:
            server.terminate()
            try:
                server.wait(timeout=5)
            except subprocess.TimeoutExpired:
                server.kill()


def review_chunk(port: int, paths: list[str], prompt: str, labels: list[str], schema=CHUNK_SCHEMA) -> str:
    content = []
    for path, label in zip(paths, labels):
        encoded = base64.b64encode(Path(path).read_bytes()).decode("ascii")
        content.extend([{"type": "text", "text": label},
                        {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{encoded}"}}])
    content.append({"type": "text", "text": prompt})
    request = {"messages": [{"role": "user", "content": content}], "temperature": 0, "max_tokens": MAX_NEW_TOKENS,
               "response_format": {"type": "json_schema", "json_schema": {"name": "qc_chunk", "schema": schema}}}
    connection = HTTPConnection("127.0.0.1", port)
    try:
        connection.request("POST", "/v1/chat/completions", json.dumps(request), {"Content-Type": "application/json"})
        response = connection.getresponse()
        if response.status != 200:
            raise RuntimeError(f"llama-server returned HTTP {response.status}")
        return json.load(response)["choices"][0]["message"]["content"]
    finally:
        connection.close()


def review_cpu_window(window, step, whisper, infer, directory, template):
    with tempfile.TemporaryDirectory(dir=directory) as working:
        wav = Path(working) / "speech.wav"
        length = str(window["to"] - window["from"])
        subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-ss", str(window["from"]), "-i", window["file"],
                        "-t", length, "-vn", "-ac", "1", "-ar", "16000", str(wav),
                        "-t", length, "-an", "-vf", f"fps=1/{step}:round=up,scale={FRAME_WIDTH}:-2",
                        "-q:v", "4", str(Path(working) / "%05d.jpg")], check=True)
        paths = [str(frame) for frame in sorted(Path(working).glob("*.jpg"))]
        words = transcribe_words(whisper, str(wav))
        return qc_scoring.review_frames(window, step, 4, paths, frame_stats(paths), infer, {"words": words}, template)


def review_windows(windows, output, review):
    """Replace the checkpoint only after both inference stages and scoring finish a window."""
    completed = []
    pending = output.with_suffix(".tmp")
    for window in windows:
        result = review(window)
        completed.append({"id": window["id"], **result})
        pending.write_text(json.dumps({"engine": "cpu", "windows": completed}), encoding="utf-8")
        pending.replace(output)


THUMBNAIL_FIELDS = ("layout", "colors", "emotion", "lettering")
THUMBNAIL_SCHEMA = {
    "type": "object",
    "properties": {field: {"type": "string", "maxLength": DEFECT_TEXT_LIMIT} for field in THUMBNAIL_FIELDS},
    "required": list(THUMBNAIL_FIELDS),
}


def describe_thumbnails(jobs, port, output):
    """Associate each observation with the original image passed to Qwen."""
    from PIL import Image

    observations = {}
    with tempfile.TemporaryDirectory(dir=output.parent) as directory:
        image_path = Path(directory) / "thumbnail.jpg"
        for item in jobs["thumbnails"]:
            with Image.open(item["file"]) as image:
                image.convert("RGB").save(image_path, format="JPEG")
            answer = review_chunk(port, [str(image_path)], jobs["prompt"], ["Thumbnail"], THUMBNAIL_SCHEMA)
            observations[item["id"]] = json.loads(answer)
    output.write_text(json.dumps(observations, ensure_ascii=False), encoding="utf-8")


def main(jobs_path, output_path, binary, model, projector, assets):
    jobs = json.loads(Path(jobs_path).read_text(encoding="utf-8"))
    if "thumbnails" in jobs:
        with llama_server(binary, model, projector) as port:
            describe_thumbnails(jobs, port, Path(output_path))
        return

    from faster_whisper import WhisperModel

    template = qc_scoring.chunk_template(jobs)
    output = Path(output_path)
    ready = Path(assets) / ".ready"
    whisper = WhisperModel("small", device="cpu", compute_type="int8", cpu_threads=4,
                           download_root=str(Path(assets) / "whisper"), local_files_only=ready.exists())
    with llama_server(binary, model, projector) as port:
        ready.touch()
        if os.environ.get("GITHUB_ENV"):
            with open(os.environ["GITHUB_ENV"], "a", encoding="utf-8") as env:
                env.write("QC_CPU_ASSETS_READY=true\n")

        def infer(batch, prompt, labels):
            return review_chunk(port, batch, prompt, labels)

        def review(window):
            return review_cpu_window(window, jobs["frameStep"], whisper, infer, output.parent, template)

        review_windows(jobs["windows"], output, review)


def stop_worker(signum, _frame):
    """Unwind llama_server on a parent timeout so its child is reaped on macOS."""
    raise SystemExit(128 + signum)


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, stop_worker)
    main(*sys.argv[1:])
