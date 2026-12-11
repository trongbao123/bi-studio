"""Kernel Kaggle QC AI (pipeline/qc-kaggle.ts đẩy lên): Qwen3-VL xem khung hình + faster-whisper nghe tiếng, chấm theo schema QC của reviewer.

KHÔNG chứa secret, không gọi API của app. Dataset đính kèm (private): jobs.json + qc_scoring.py + w<i>.mp4 (proxy từng cửa sổ).
  jobs.json: {"vlm": "...", "asr": "...", "frameStep": 3, "chunkFrames": 8,
              "windows": [{"id": "w0", "from": 0, "to": 600, "file": "w0.mp4", "context": "...", "cues": [{"start", "end", "text"}]}]}
Ra (/kaggle/working): results.json = {"engine", "models", "frameStep", "windows": [{"id", "scores", "issues", "stats"}]}.
  scores: 8 tiêu chí 0–100 hoặc null (musicSfx luôn null — chưa có số đo âm đủ tin; characterConsistency/subtitles null khi cụm khung không có người/chữ).
  issues: {"at", "until", "criterion", "severity", "note", "suggestion"} — giây TÍNH TỪ ĐẦU CỬA SỔ (TS cộng window.from).
Log: `MTS_QC ...` mỗi bước. Thiếu GPU → MTS_NO_GPU (mã 3); thiếu jobs.json → MTS_NO_INPUT (mã 4); mọi cụm VLM hỏng → MTS_VLM_FAILED (mã 5).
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
BLACK_LUMA = 10.0
BLACK_STDDEV = 6.0
MAX_NEW_TOKENS = 450
MAX_BAD_CHUNK_RATIO = 0.5
VLM_NOTE_LIMIT = 300


def log(text: str) -> None:
    print(text, flush=True)


def die(mark: str, message: str, code: int) -> None:
    log(f"{mark} {message}")
    sys.exit(code)


def find_input(name: str) -> str | None:
    found = glob.glob(f"/kaggle/input/**/{name}", recursive=True)
    return found[0] if found else None


def shell(args: list[str]) -> None:
    subprocess.run(args, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)


def install_dependencies() -> None:
    packages = ["transformers>=4.57.0", "accelerate", "faster-whisper>=1.1.0", "pillow"]
    subprocess.run([sys.executable, "-m", "pip", "install", "-q", *packages], check=True)


def extract_audio(video: str, out: str) -> None:
    shell(["ffmpeg", "-y", "-i", video, "-vn", "-ac", "1", "-ar", "16000", out])


def extract_frames(video: str, out_dir: str, step: int) -> list[str]:
    os.makedirs(out_dir, exist_ok=True)
    shell(["ffmpeg", "-y", "-i", video, "-vf", f"fps=1/{step},scale={FRAME_WIDTH}:-2", "-q:v", "4", f"{out_dir}/%05d.jpg"])
    return sorted(glob.glob(f"{out_dir}/*.jpg"))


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
            segments, info = model.transcribe(wav, language="vi", word_timestamps=True, vad_filter=False, beam_size=1)
            words = [{"word": w.word.strip(), "start": float(w.start), "end": float(w.end)} for seg in segments for w in (seg.words or [])]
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


def chunk_prompt(o: dict) -> str:
    return (
        f"Bạn là QC video của kênh YouTube kể chuyện. Đây là {o['count']} khung hình liên tiếp, cách nhau {o['step']} giây, "
        f"từ giây {o['t0']:.0f} đến {o['t1']:.0f} của một đoạn video.\n"
        f"Lời kể (giọng đọc) trong đoạn này: «{o['narration'] or '(không có lời kể)'}»\n"
        f"Bối cảnh kênh: {o['context'][:500]}\n"
        "Liệt kê LỖI NHÌN THẤY được, không bịa; không có lỗi thì defects rỗng. criterion thuộc: "
        "visualMatch (hình không khớp lời kể, lạc cảnh/bối cảnh), characterConsistency (nhân vật đổi diện mạo, biến dạng mặt/tay), "
        "technical (khung đen, méo, vỡ hình, nhoè, chồng lớp lạ), subtitles (phụ đề chồng nhau, cắt cụt, khó đọc, sai chính tả rõ), "
        "pacing (nhiều khung giống hệt nhau, cảnh lặp lại). severity: major|minor. first_frame/last_frame là số thứ tự khung (từ 1).\n"
        'Trả CHỈ một JSON: {"has_people": bool, "has_subtitles": bool, "defects": [{"criterion": str, "severity": str, '
        '"first_frame": int, "last_frame": int, "note": str, "suggestion": str}]}'
    )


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


def narration_between(cues: list[dict], start: float, end: float) -> str:
    return " ".join(cue["text"] for cue in cues if cue["end"] > start and cue["start"] < end)


def defects_to_issues(defects: list[dict], t0: float, step: int, duration: float) -> list[dict]:
    issues = []
    for defect in defects:
        try:
            first, last = int(defect["first_frame"]), int(defect["last_frame"])
        except (KeyError, TypeError, ValueError):
            continue
        at = min(max(t0 + (first - 1) * step, 0.0), max(duration - 1.0, 0.0))
        until = min(max(t0 + max(last, first) * step, at + 1.0), duration)
        note = str(defect.get("note", "")).strip()[:VLM_NOTE_LIMIT]
        if not note or until <= at:
            continue
        issues.append({"at": round(at, 2), "until": round(until, 2), "criterion": defect.get("criterion"), "severity": "major" if defect.get("severity") == "major" else "minor",
                       "note": note, "suggestion": str(defect.get("suggestion", "")).strip()[:VLM_NOTE_LIMIT] or "Xem lại đoạn này và dựng lại cho khớp lời kể."})
    return issues


def black_frame_issues(stats: list[dict], step: int, duration: float) -> list[dict]:
    issues = []
    for index, stat in enumerate(stats):
        if stat["luma"] < BLACK_LUMA and stat["std"] < BLACK_STDDEV:
            at = index * step
            issues.append({"at": float(at), "until": float(min(at + step, duration)), "criterion": "technical", "severity": "major",
                           "note": f"Khung hình gần như đen hoàn toàn quanh giây {at} (luma {stat['luma']:.1f}).", "suggestion": "Kiểm tra ảnh/clip của cảnh này, thay hoặc cắt đoạn đen."})
    return issues


def review_window(window: dict, step: int, chunk_size: int, vlm_state: dict, scoring, asr: dict) -> dict:
    from PIL import Image

    started = time.time()
    duration = float(window["to"] - window["from"])
    paths = extract_frames(window["file_path"], f"{FRAMES_DIR}/{window['id']}", step)
    stats = frame_stats(paths)
    issues = black_frame_issues(stats, step, duration)
    chunk_scores, bad_chunks = [], 0
    for begin in range(0, len(paths), chunk_size):
        batch = paths[begin:begin + chunk_size]
        t0 = begin * step
        images = [Image.open(path).convert("RGB") for path in batch]
        labels = [f"Khung {i + 1} (giây {t0 + i * step}):" for i in range(len(batch))]
        prompt = chunk_prompt({"count": len(batch), "step": step, "t0": t0, "t1": t0 + len(batch) * step, "narration": narration_between(window["cues"], t0, t0 + len(batch) * step), "context": window["context"]})
        text = run_chunk(vlm_state["model"], vlm_state["processor"], images, prompt, labels)
        if scoring.looks_like_fp16_garbage(text) and not vlm_state.get("reloaded"):
            raise RuntimeError("fp16_garbage")
        parsed = scoring.extract_json_object(text)
        if parsed is None or not isinstance(parsed.get("defects"), list) or any(type(parsed.get(key)) is not bool for key in ("has_people", "has_subtitles")):
            bad_chunks += 1
            log(f"MTS_QC vlm_bad_json id={window['id']} chunk={begin // chunk_size} head={text[:80]!r}")
            continue
        defects = [d for d in parsed.get("defects", []) if isinstance(d, dict)]
        issues += defects_to_issues(defects, t0, step, duration)
        scores = scoring.chunk_scores_from_defects(defects)
        if not parsed.get("has_people"):
            scores["characterConsistency"] = None
        if not parsed.get("has_subtitles"):
            scores["subtitles"] = None
        chunk_scores.append(scores)
    chunks_total = (len(paths) + chunk_size - 1) // chunk_size
    if chunks_total == 0 or bad_chunks / chunks_total > MAX_BAD_CHUNK_RATIO or not chunk_scores:
        die("MTS_VLM_FAILED", f"id={window['id']} bad={bad_chunks}/{chunks_total}", 5)
    merged = scoring.merge_chunk_scores(chunk_scores)
    for stat_issue in [i for i in issues if i["criterion"] == "technical" and i["note"].startswith("Khung hình gần như đen")]:
        merged["technical"] = scoring.clamp_score(merged["technical"] - scoring.PENALTY_MAJOR)
    return {"scores": finish_scores(merged, window, asr, issues, scoring), "issues": issues,
            "stats": {"frames": len(paths), "chunks": chunks_total, "badChunks": bad_chunks, "vlmSeconds": round(time.time() - started, 1)}}


def finish_scores(merged: dict, window: dict, asr: dict, issues: list[dict], scoring) -> dict:
    """Ghép điểm VLM với điểm ASR; musicSfx để null; retentionRisk suy từ pacing + visualMatch (ghi rõ trong báo cáo, không phải số đo riêng)."""
    scores = dict(merged)
    scores["musicSfx"] = None
    speech = scoring.score_voice_and_subtitles(window["cues"], asr["words"]) if asr["words"] else None
    scores["voice"] = speech["voice"] if speech else None
    timing = speech["subtitleTiming"] if speech else None
    vlm_subtitles = scores["subtitles"]
    parts = [value for value in (timing, vlm_subtitles) if value is not None]
    scores["subtitles"] = scoring.clamp_score(sum(parts) / len(parts)) if parts else None
    if speech:
        issues += speech_issues(speech, window)
    base = [value for value in (scores["pacing"], scores["visualMatch"]) if value is not None]
    scores["retentionRisk"] = scoring.clamp_score(sum(base) / len(base)) if base else None
    return scores


def speech_issues(speech: dict, window: dict) -> list[dict]:
    duration = float(window["to"] - window["from"])
    found = []
    for bad in speech["badCues"]:
        cue = bad["cue"]
        misread = bad["wer"] >= 0.5
        found.append({
            "at": round(max(cue["start"], 0.0), 2), "until": round(min(max(cue["end"], cue["start"] + 1.0), duration), 2),
            "criterion": "voice" if misread else "subtitles", "severity": "major" if misread else "minor",
            "note": (f"Giọng đọc không khớp lời kể (WER cục bộ {bad['wer']}); ASR nghe: «{bad['heard'][:160]}»" if misread
                     else f"Phụ đề lệch tiếng {bad['offset']:+.1f} giây ở câu «{cue['text'][:80]}»"),
            "suggestion": "Đọc lại/ghép lại đoạn tiếng này." if misread else "Căn lại mốc phụ đề theo giọng đọc.",
        })
    return found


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
            result = review_window(window, jobs["frameStep"], jobs["chunkFrames"], vlm_state, scoring, asr[window["id"]])
        except RuntimeError as error:
            if str(error) != "fp16_garbage":
                raise
            log("MTS_QC fp16_garbage → nạp lại bfloat16")
            del vlm_state["model"]
            torch.cuda.empty_cache()
            vlm_state = load_vlm_checked(jobs, "bfloat16")
            result = review_window(window, jobs["frameStep"], jobs["chunkFrames"], vlm_state, scoring, asr[window["id"]])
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
