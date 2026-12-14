"""Kernel Kaggle QC AI (pipeline/qc-kaggle.ts đẩy lên): Qwen3-VL xem khung hình + faster-whisper nghe tiếng, chấm theo schema QC của reviewer.

KHÔNG chứa secret, không gọi API của app. Dataset đính kèm (private): jobs.json + qc_scoring.py + w<i>.mp4 (proxy từng cửa sổ).
  jobs.json: {"vlm": "...", "asr": "...", "frameStep": 3, "chunkFrames": 8, "prompts": {"qc.chunk": "<template>"},
              "windows": [{"id": "w0", "from": 0, "to": 600, "file": "w0.mp4", "context": "...", "cues": [{"start", "end", "text"}]}]}
Ra (/kaggle/working): results.json = {"engine", "models", "frameStep", "windows": [{"id", "scores", "issues", "stats"}]}.
  scores: 8 tiêu chí 0–100 hoặc null (musicSfx luôn null — chưa có số đo âm đủ tin; characterConsistency/subtitles null khi cụm khung không có người/chữ).
  issues: {"at", "until", "criterion", "severity", "note", "suggestion"} — giây TÍNH TỪ ĐẦU CỬA SỔ (TS cộng window.from).
Log: `MTS_QC ...` mỗi bước. Thiếu GPU → MTS_NO_GPU (mã 3); thiếu jobs.json → MTS_NO_INPUT (mã 4); mọi cụm VLM hỏng → MTS_VLM_FAILED (mã 5); thiếu prompts.qc.chunk → MTS_NO_PROMPT (mã 6).
"""
from __future__ import annotations

import glob
import json
import os
import subprocess
import sys
import time

WORK = "/kaggle/working"
FRAMES_DIR = "/tmp/qc-frames"
FRAME_WIDTH = 640
MAX_NEW_TOKENS = 450


def log(text: str) -> None:
    print(text, flush=True)


def die(mark: str, message: str, code: int) -> None:
    log(f"{mark} {message}")
    sys.exit(code)


def require_chunk_template(jobs: dict) -> str:
    """Template prompt cụm khung hình từ jobs.json; thiếu → MTS_NO_PROMPT (mã 6), không log nội dung."""
    import qc_scoring

    try:
        return qc_scoring.chunk_template(jobs)
    except qc_scoring.PromptMissing as error:
        die("MTS_NO_PROMPT", str(error), 6)


def find_input(name: str) -> str | None:
    found = glob.glob(f"/kaggle/input/**/{name}", recursive=True)
    return found[0] if found else None


def shell(args: list[str]) -> None:
    subprocess.run(args, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)


def install_dependencies() -> None:
    packages = ["transformers>=4.57.0", "accelerate", "faster-whisper>=1.1.0", "av<19", "pillow"]
    subprocess.run([sys.executable, "-m", "pip", "install", "-q", *packages], check=True)


def extract_audio(video: str, out: str) -> None:
    shell(["ffmpeg", "-y", "-i", video, "-vn", "-ac", "1", "-ar", "16000", out])


def extract_frames(video: str, out_dir: str, step: int) -> list[str]:
    os.makedirs(out_dir, exist_ok=True)
    shell(["ffmpeg", "-y", "-i", video, "-vf", f"fps=1/{step},scale={FRAME_WIDTH}:-2", "-q:v", "4", f"{out_dir}/%05d.jpg"])
    return sorted(glob.glob(f"{out_dir}/*.jpg"))


def transcribe_words(model, wav: str) -> list[dict]:
    segments, _ = model.transcribe(wav, language="vi", word_timestamps=True, vad_filter=False, beam_size=1)
    return [{"word": word.word.strip(), "start": float(word.start), "end": float(word.end)}
            for segment in segments for word in (segment.words or [])]


def transcribe_windows(jobs: dict, scoring) -> dict[str, dict]:
    """Whisper từng cửa sổ → từ có mốc giây. Lỗi môi trường (cuDNN…) → thử CPU int8; vẫn lỗi → asr=None cho cửa sổ đó (voice/subtitles = null)."""
    from faster_whisper import WhisperModel

    started = time.time()
    try:
        model = WhisperModel(jobs["asr"], device="cuda", compute_type="float16")
        device = "cuda"
    except Exception as error:  # noqa: BLE001 — môi trường Kaggle đổi theo ngày
        log(f"MTS_QC asr_gpu_failed {type(error).__name__}: {str(error)[:200]} → CPU int8")
        model = WhisperModel(jobs["asr"], device="cpu", compute_type="int8")
        device = "cpu"
    results: dict[str, dict] = {}
    for window in jobs["windows"]:
        wav = f"/tmp/{window['id']}.wav"
        t0 = time.time()
        try:
            extract_audio(window["file_path"], wav)
            words = transcribe_words(model, wav)
            results[window["id"]] = {"words": words, "seconds": round(time.time() - t0, 1)}
            log(f"MTS_QC asr id={window['id']} device={device} words={len(words)} sec={time.time() - t0:.1f}")
        except Exception as error:  # noqa: BLE001
            log(f"MTS_QC asr_failed id={window['id']} {type(error).__name__}: {str(error)[:200]}")
            raise
    log(f"MTS_QC asr_total sec={time.time() - started:.1f}")
    del model
    return results


def load_vlm(name: str, dtype_name: str):
    import torch
    from transformers import AutoProcessor, Qwen3VLForConditionalGeneration

    dtype = getattr(torch, dtype_name)
    gpus = torch.cuda.device_count()
    max_memory = {index: "13GiB" for index in range(gpus)}
    model = Qwen3VLForConditionalGeneration.from_pretrained(name, dtype=dtype, device_map="auto", max_memory=max_memory, attn_implementation="sdpa")
    processor = AutoProcessor.from_pretrained(name)
    return model, processor


def frame_stats(paths: list[str]) -> list[dict]:
    from PIL import Image, ImageStat

    stats = []
    for path in paths:
        with Image.open(path) as image:
            gray = image.convert("L")
            measured = ImageStat.Stat(gray)
            stats.append({"luma": measured.mean[0], "std": measured.stddev[0]})
    return stats


def run_chunk(model, processor, images, prompt: str, labels: list[str]) -> str:
    content = []
    for image, label in zip(images, labels):
        content += [{"type": "text", "text": label}, {"type": "image", "image": image}]
    content.append({"type": "text", "text": prompt})
    inputs = processor.apply_chat_template([{"role": "user", "content": content}], tokenize=True, add_generation_prompt=True, return_dict=True, return_tensors="pt")
    inputs = inputs.to(model.device)
    generated = model.generate(**inputs, max_new_tokens=MAX_NEW_TOKENS, do_sample=False)
    trimmed = generated[0][inputs.input_ids.shape[1]:]
    return processor.decode(trimmed, skip_special_tokens=True)


def review_window(window: dict, step: int, chunk_size: int, vlm_state: dict, scoring, asr: dict, template: str) -> dict:
    from PIL import Image

    def infer(batch, prompt, labels):
        images = []
        for path in batch:
            with Image.open(path) as image:
                images.append(image.convert("RGB"))
        text = run_chunk(vlm_state["model"], vlm_state["processor"], images, prompt, labels)
        if scoring.looks_like_fp16_garbage(text) and not vlm_state.get("reloaded"):
            raise RuntimeError("fp16_garbage")
        return text

    started = time.time()
    paths = extract_frames(window["file_path"], f"{FRAMES_DIR}/{window['id']}", step)
    try:
        result = scoring.review_frames(window, step, chunk_size, paths, frame_stats(paths), infer, asr, template)
    except ValueError as error:
        die("MTS_VLM_FAILED", str(error), 5)
    result["stats"]["vlmSeconds"] = round(time.time() - started, 1)
    return result


def load_vlm_checked(jobs: dict, dtype_name: str):
    model, processor = load_vlm(jobs["vlm"], dtype_name)
    return {"model": model, "processor": processor, "reloaded": dtype_name != "float16"}


def main() -> None:
    import torch

    if not torch.cuda.is_available():
        die("MTS_NO_GPU", "kernel không có GPU", 3)
    jobs_path = find_input("jobs.json")
    scoring_path = find_input("qc_scoring.py")
    if not jobs_path or not scoring_path:
        die("MTS_NO_INPUT", "thiếu jobs.json hoặc qc_scoring.py", 4)
    sys.path.insert(0, os.path.dirname(scoring_path))
    import qc_scoring as scoring

    jobs = json.load(open(jobs_path, encoding="utf-8"))
    template = require_chunk_template(jobs)
    for window in jobs["windows"]:
        window["file_path"] = find_input(window["file"])
        if not window["file_path"]:
            die("MTS_NO_INPUT", f"thiếu {window['file']}", 4)
    started = time.time()
    install_dependencies()
    log(f"MTS_QC install sec={time.time() - started:.1f} gpus={torch.cuda.device_count()} {torch.cuda.get_device_name(0)}")
    asr = transcribe_windows(jobs, scoring)
    torch.cuda.empty_cache()
    load_started = time.time()
    vlm_state = load_vlm_checked(jobs, "float16")
    log(f"MTS_QC vlm_loaded sec={time.time() - load_started:.1f}")
    results = []
    for window in jobs["windows"]:
        try:
            result = review_window(window, jobs["frameStep"], jobs["chunkFrames"], vlm_state, scoring, asr[window["id"]], template)
        except RuntimeError as error:
            if str(error) != "fp16_garbage":
                raise
            log("MTS_QC fp16_garbage → nạp lại bfloat16")
            del vlm_state["model"]
            torch.cuda.empty_cache()
            vlm_state = load_vlm_checked(jobs, "bfloat16")
            result = review_window(window, jobs["frameStep"], jobs["chunkFrames"], vlm_state, scoring, asr[window["id"]], template)
        result["id"] = window["id"]
        result["stats"]["asrSeconds"] = asr[window["id"]]["seconds"]
        result["stats"]["vramPeakGb"] = [round(torch.cuda.max_memory_allocated(i) / 2**30, 1) for i in range(torch.cuda.device_count())]
        log(f"MTS_QC window id={window['id']} scores={json.dumps(result['scores'])} issues={len(result['issues'])} stats={json.dumps(result['stats'])}")
        results.append(result)
    out = {"engine": "kaggle-vlm", "models": {"vlm": jobs["vlm"], "asr": jobs["asr"], "dtype": "bfloat16" if vlm_state["reloaded"] else "float16"}, "frameStep": jobs["frameStep"], "windows": results}
    json.dump(out, open(f"{WORK}/results.json", "w", encoding="utf-8"), ensure_ascii=False)
    log(f"MTS_QC done total_sec={time.time() - started:.1f}")


if __name__ == "__main__":
    main()
