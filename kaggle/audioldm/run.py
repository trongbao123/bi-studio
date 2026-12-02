"""Kernel Kaggle: sinh hiệu ứng tiếng (SFX) bằng AudioLDM2 theo mô tả, gom nhiều mô tả vào 1 lần chạy
(pipeline/sfx-library.ts gọi runSfxQueue — một kernel cho cả hàng đợi, không đẩy kernel riêng mỗi mô tả).

Dataset đính kèm (private): jobs.json {"items": [{"key": "<sha1 16 ký tự>", "type": "<SfxType>", "description": "..."}]}
Ra (/kaggle/working): sfx-<key>.wav (48 kHz mono) + results.json.
Log: mỗi mô tả một dòng `MTS_SFX key=<key> ok=<0|1> sec=<giây tạo>`.
Không có GPU thì in MTS_NO_GPU rồi thoát mã 3; thiếu jobs.json thì MTS_NO_INPUT, mã 4.
"""
import glob
import json
import os
import sys
import time

import scipy.io.wavfile as wavfile

WORK = "/kaggle/working"
MODEL_ID = "cvssp/audioldm2"
SAMPLE_RATE = 16000  # AudioLDM2 sinh ở 16 kHz — sfxFor() không ràng buộc sample rate nên không resample ở đây.
AUDIO_SECONDS = 4.0
INFERENCE_STEPS = 50
GUIDANCE_SCALE = 3.5


def log(text: str) -> None:
    print(text, flush=True)


def die(mark: str, message: str, code: int) -> None:
    log(f"{mark} {message}")
    sys.exit(code)


def find_jobs() -> str | None:
    found = glob.glob("/kaggle/input/**/jobs.json", recursive=True)
    return found[0] if found else None


def main() -> None:
    jobs_file = find_jobs()
    if not jobs_file:
        die("MTS_NO_INPUT", "thiếu jobs.json trong /kaggle/input", 4)
    jobs = json.load(open(jobs_file, encoding="utf-8"))

    import torch

    if not torch.cuda.is_available():
        die("MTS_NO_GPU", "kernel chạy không có accelerator", 3)
    log(f"GPU: {torch.cuda.get_device_name(0)}")

    from diffusers import AudioLDM2Pipeline

    t0 = time.time()
    pipe = AudioLDM2Pipeline.from_pretrained(MODEL_ID, torch_dtype=torch.float16).to("cuda")
    log(f"Nạp {MODEL_ID}: {time.time() - t0:.1f}s")

    generator = torch.Generator("cuda").manual_seed(42)
    results = {"model": MODEL_ID, "items": []}
    for item in jobs["items"]:
        started = time.time()
        key = item["key"]
        try:
            audio = pipe(
                prompt=item["description"],
                num_inference_steps=INFERENCE_STEPS,
                guidance_scale=GUIDANCE_SCALE,
                audio_length_in_s=AUDIO_SECONDS,
                generator=generator,
            ).audios[0]
            wavfile.write(os.path.join(WORK, f"sfx-{key}.wav"), SAMPLE_RATE, audio)
            seconds, ok = time.time() - started, 1
            results["items"].append({"key": key, "ok": True, "sec": round(seconds, 1)})
        except Exception as e:  # noqa: BLE001 — 1 mô tả lỗi không chặn các mô tả sau (phía Node giữ hàng đợi đoạn thiếu)
            seconds, ok = time.time() - started, 0
            results["items"].append({"key": key, "ok": False, "error": f"{type(e).__name__}: {e}"[:300]})
        log(f"MTS_SFX key={key} ok={ok} sec={seconds:.1f}")
        json.dump(results, open(os.path.join(WORK, "results.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    log(f"Xong {sum(1 for r in results['items'] if r['ok'])}/{len(results['items'])} mô tả, tổng {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
