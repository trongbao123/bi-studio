"""Kernel Kaggle đọc giọng VieNeu-TTS (pipeline/tts-kaggle.ts đẩy lên). KHÔNG chứa secret, không gọi API của app.

Dataset đính kèm (private): jobs.json + tts_vieneu.py (bản trong repo — dùng lại đúng logic chia khúc/đo/đọc lại của máy local).
  jobs.json: {"device": "cuda" | "cpu", "voice": "Đức Trí", "items": [{"i": 0, "text": "..."}]}
Ra (/kaggle/working): tts-<i:03d>.wav (24 kHz mono PCM16 — đúng định dạng speakVieneu) + results.json.
Log: mỗi đoạn một dòng `MTS_TTS i=<i> ok=<0|1> sec=<giây tính> audio=<giây âm thanh>`.
Không có GPU thì in MTS_NO_GPU rồi thoát mã 3; thiếu jobs.json thì MTS_NO_INPUT, mã 4.
"""
from __future__ import annotations


import glob
import hashlib
import json
import os
import subprocess
import sys
import time

import numpy as np
import soundfile as sf

WORK = "/kaggle/working"
VIENEU_PIN = "vieneu==3.8.5"  # đúng bản .github/actions/setup-vieneu
OUT_RATE = 24000
SRC_RATE = 48000
ALIGN_LANGUAGE = "vi"  # WhisperX căn phụ đề theo giọng thật (§7.2) — jobs.json có "align": true mới chạy bước này.


def log(text: str) -> None:
    print(text, flush=True)


def die(mark: str, message: str, code: int) -> None:
    log(f"{mark} {message}")
    sys.exit(code)


def find_input(name: str) -> str | None:
    found = glob.glob(f"/kaggle/input/**/{name}", recursive=True)
    return found[0] if found else None


def to_24k_mono(audio: np.ndarray) -> np.ndarray:
    """48 kHz → 24 kHz (lọc khử răng cưa), cùng định dạng mà ffmpeg `-ar 24000 -ac 1` tạo ở máy local."""
    try:
        from scipy.signal import resample_poly

        return resample_poly(audio, 1, SRC_RATE // OUT_RATE).astype(np.float32)
    except ImportError:
        even = audio[: len(audio) // 2 * 2]
        return even.reshape(-1, 2).mean(axis=1).astype(np.float32)


def align_chunk(whisperx, model_a, metadata, device: str, wav_path: str, text: str, offset: float) -> list[dict]:
    """1 đoạn đã đọc → mốc (start/end/text) của WhisperX, dồn theo `offset` (giây đã đọc trước đó) để ghép liền mạch cả chương."""
    audio = whisperx.load_audio(wav_path)
    segment = {"text": text, "start": 0.0, "end": len(audio) / whisperx.audio.SAMPLE_RATE}
    aligned = whisperx.align([segment], model_a, metadata, audio, device, return_char_alignments=False)
    return [
        {"start": round(s["start"] + offset, 3), "end": round(s["end"] + offset, 3), "text": s["text"].strip()}
        for s in aligned["segments"]
        if s.get("text", "").strip()
    ]


def _align_all_chunks(jobs: dict, results: dict) -> list[dict]:
    """Căn mốc khi toàn bộ đoạn có audio và phụ đề. Thiếu đoạn sẽ làm lệch offset các đoạn sau."""
    import whisperx

    device = "cuda" if jobs.get("device", "cuda") == "cuda" else "cpu"
    model_a, metadata = whisperx.load_align_model(language_code=ALIGN_LANGUAGE, device=device)
    by_i = {r["i"]: r for r in results["items"]}
    cues: list[dict] = []
    offset = 0.0
    for item in jobs["items"]:
        result = by_i.get(item["i"])
        if not result or not result["ok"]:
            return []
        wav_path = os.path.join(WORK, f"tts-{item['i']:03d}.wav")
        try:
            chunk_cues = align_chunk(whisperx, model_a, metadata, device, wav_path, item["text"], offset)
            if not chunk_cues:
                return []
            cues.extend(chunk_cues)
        except Exception as e:  # noqa: BLE001 — giữ audio TTS khi WhisperX lỗi
            log(f"MTS_ALIGN_SKIP đoạn {item['i']}: {type(e).__name__}: {e}")
            return []
        offset += result["audio_s"]
    return cues


def _align_texts_hash(jobs: dict) -> str:
    """PHẢI khớp thuật toán Node (`alignTextsHash`, `pipeline/tts-kaggle.ts`): sha1("\\n".join(texts))."""
    texts = [item["text"] for item in jobs["items"]]
    return hashlib.sha1("\n".join(texts).encode("utf-8")).hexdigest()


def run_align(jobs: dict, results: dict) -> None:
    """Căn mốc phụ đề rồi ghi `align.json` (vân tay giọng/văn bản + cues) — BẮT RỘNG mọi lỗi (không chỉ thiếu
    whisperx): alignment là bước PHỤ sau khi kernel TTS đã đọc xong giọng (việc CHÍNH) — lỗi ở bất cứ đâu trong
    bước này (thiếu gói, model không nạp, lỗi lạ khác) chỉ bỏ qua, KHÔNG được làm hỏng/thoát kernel. Thiếu
    align.json thì phía Node (`alignedCues`) giữ mốc silencedetect hiện tại."""
    try:
        cues = _align_all_chunks(jobs, results)
        if not cues:
            log("MTS_ALIGN_SKIP không có mốc nào")
            return
        envelope = {"voice": jobs["alignment_voice"], "textsHash": _align_texts_hash(jobs), "chunks": len(jobs["items"]), "cues": cues}
        json.dump(envelope, open(os.path.join(WORK, "align.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        log(f"MTS_ALIGN ok cues={len(cues)}")
    except Exception as e:  # noqa: BLE001 — cố ý bắt rộng (xem TSDoc trên): alignment KHÔNG BAO GIỜ được làm hỏng kernel TTS chính
        log(f"MTS_ALIGN_SKIP lỗi không lường trước: {type(e).__name__}: {e}")


def main() -> None:
    jobs_file, base_file = find_input("jobs.json"), find_input("tts_vieneu.py")
    if not jobs_file or not base_file:
        die("MTS_NO_INPUT", "thiếu jobs.json / tts_vieneu.py trong /kaggle/input", 4)
    jobs = json.load(open(jobs_file, encoding="utf-8"))
    device = jobs.get("device", "cuda")
    if device == "cuda":
        import torch

        if not torch.cuda.is_available():
            die("MTS_NO_GPU", "kernel chạy không có accelerator", 3)
        log(f"GPU: {torch.cuda.get_device_name(0)}")

    t0 = time.time()
    subprocess.run([sys.executable, "-m", "pip", "install", "-q", VIENEU_PIN], check=False, capture_output=True, timeout=1200)
    sys.path.insert(0, os.path.dirname(base_file))
    import tts_vieneu as base

    tts = base.load_model(device, os.cpu_count() or 0)
    presets = list(tts.list_preset_voices())
    log(f"Nạp model {device}: {time.time() - t0:.1f}s")

    results = {"device": device, "voice": jobs["voice"], "load_s": round(time.time() - t0, 1), "items": []}
    for item in jobs["items"]:
        started = time.time()
        i = item["i"]
        try:
            voice = base.voice_id(presets, item.get("voice", jobs["voice"]))
            audio, retries = base.speak_text(tts, voice, item["text"])
            out = to_24k_mono(audio)
            partial = os.path.join(WORK, f"tts-{i:03d}.tmp.wav")
            sf.write(partial, out, OUT_RATE, subtype="PCM_16")
            os.replace(partial, os.path.join(WORK, f"tts-{i:03d}.wav"))
            seconds, ok, audio_s = time.time() - started, 1, len(out) / OUT_RATE
            results["items"].append({"i": i, "ok": True, "sec": round(seconds, 1), "audio_s": round(audio_s, 1), "retries": retries})
        except Exception as e:  # noqa: BLE001 — một đoạn lỗi không chặn các đoạn sau (phía Node đọc local đoạn thiếu)
            seconds, ok, audio_s = time.time() - started, 0, 0.0
            results["items"].append({"i": i, "ok": False, "error": f"{type(e).__name__}: {e}"[:300]})
        log(f"MTS_TTS i={i} ok={ok} sec={seconds:.1f} audio={audio_s:.1f}")
        json.dump(results, open(os.path.join(WORK, "results.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    log(f"Xong {sum(1 for r in results['items'] if r['ok'])}/{len(results['items'])} đoạn, tổng {time.time() - t0:.1f}s")
    if jobs.get("align"):
        run_align(jobs, results)


if __name__ == "__main__":
    main()
