"""Kernel Kaggle: sinh nhạc nền (KHÔNG lời) bằng MusicGen theo mô tả, gom nhiều bài vào 1 lần chạy
(pipeline/music-generate.ts đẩy một kernel cho mọi mood còn thiếu).

Dataset đính kèm (private): jobs.json {"items": [{"key": "<id>", "channel": "...", "mood": "...", "prompt": "...", "seconds": 40}]}
Ra (/kaggle/working): music-<key>.wav (32 kHz mono) + results.json.
Log: mỗi bài một dòng `MTS_MUSIC key=<key> ok=<0|1> sec=<giây tạo>`.
Không có GPU thì in MTS_NO_GPU rồi thoát mã 3; thiếu jobs.json thì MTS_NO_INPUT, mã 4.
"""
import glob
import json
import os
import sys
import time

import scipy.io.wavfile as wavfile

WORK = "/kaggle/working"
MODEL_PRIMARY = "facebook/musicgen-medium"
MODEL_FALLBACK = "facebook/musicgen-small"  # medium cần ~16 GB VRAM với fp16 + sinh dài; thiếu thì dùng small
TOKENS_PER_SECOND = 50  # MusicGen: khung 50 Hz của EnCodec 32 kHz
GUIDANCE_SCALE = 3.0
DEFAULT_SECONDS = 40
MAX_SECONDS = 60  # xa hơn 30 s là ngoài vùng huấn luyện, chất lượng tụt — hậu kỳ chỉ cần ≥ 40 s


def log(text: str) -> None:
    print(text, flush=True)


def die(mark: str, message: str, code: int) -> None:
    log(f"{mark} {message}")
    sys.exit(code)


def find_jobs() -> str | None:
    found = glob.glob("/kaggle/input/**/jobs.json", recursive=True)
    return found[0] if found else None


def load_model(model_id: str):
    from transformers import AutoProcessor, MusicgenForConditionalGeneration
    import torch

    processor = AutoProcessor.from_pretrained(model_id)
    model = MusicgenForConditionalGeneration.from_pretrained(model_id, torch_dtype=torch.float16).to("cuda")
    return processor, model


def load_with_fallback():
    import torch

    try:
        return MODEL_PRIMARY, *load_model(MODEL_PRIMARY)
    except (torch.cuda.OutOfMemoryError, RuntimeError) as e:
        log(f"Nạp {MODEL_PRIMARY} lỗi ({type(e).__name__}) — rơi về {MODEL_FALLBACK}")
        torch.cuda.empty_cache()
        return MODEL_FALLBACK, *load_model(MODEL_FALLBACK)


def generate(processor, model, item: dict):
    seconds = min(MAX_SECONDS, float(item.get("seconds") or DEFAULT_SECONDS))
    inputs = processor(text=[item["prompt"]], padding=True, return_tensors="pt").to("cuda")
    tokens = model.generate(**inputs, do_sample=True, guidance_scale=GUIDANCE_SCALE, max_new_tokens=int(seconds * TOKENS_PER_SECOND))
    return tokens[0, 0].float().cpu().numpy()


def main() -> None:
    jobs_file = find_jobs()
    if not jobs_file:
        die("MTS_NO_INPUT", "thiếu jobs.json trong /kaggle/input", 4)
    jobs = json.load(open(jobs_file, encoding="utf-8"))

    import torch

    if not torch.cuda.is_available():
        die("MTS_NO_GPU", "kernel chạy không có accelerator", 3)
    log(f"GPU: {torch.cuda.get_device_name(0)}")

    t0 = time.time()
    model_id, processor, model = load_with_fallback()
    sample_rate = model.config.audio_encoder.sampling_rate
    log(f"Nạp {model_id}: {time.time() - t0:.1f}s, {sample_rate} Hz")

    results = {"model": model_id, "items": []}
    for item in jobs["items"]:
        started = time.time()
        key = item["key"]
        try:
            audio = generate(processor, model, item)
            wavfile.write(os.path.join(WORK, f"music-{key}.wav"), sample_rate, audio)
            seconds, ok = time.time() - started, 1
            results["items"].append({"key": key, "ok": True, "sec": round(seconds, 1)})
        except Exception as e:  # noqa: BLE001 — 1 bài lỗi không chặn các bài sau (lượt daily sau sinh bù)
            seconds, ok = time.time() - started, 0
            results["items"].append({"key": key, "ok": False, "error": f"{type(e).__name__}: {e}"[:300]})
            torch.cuda.empty_cache()
        log(f"MTS_MUSIC key={key} ok={ok} sec={seconds:.1f}")
        json.dump(results, open(os.path.join(WORK, "results.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    log(f"Xong {sum(1 for r in results['items'] if r['ok'])}/{len(results['items'])} bài, tổng {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
