"""Kernel Kaggle: sinh nhạc nền KHÔNG lời bằng ACE-Step v1 (Apache 2.0) theo mô tả, gom nhiều bài vào 1 lần chạy
(pipeline/music-generate.ts đẩy một kernel cho các mood còn thiếu, tối đa MAX_TRACKS_PER_RUN bài).

Nguồn đã đối chiếu 8/12/2026: github.com/ace-step/ACE-Step (giấy phép Apache 2.0), huggingface.co/ACE-Step/ACE-Step-v1-3.5B
(license: apache-2.0). API: acestep.pipeline_ace_step.ACEStepPipeline(checkpoint_dir, dtype, torch_compile, cpu_offload,
overlapped_decode); gọi pipe(format, audio_duration, prompt, lyrics, infer_step, guidance_scale, manual_seeds, save_path).
Đầu ra 48 kHz stereo. Không có chế độ "instrumental" riêng: prompt dạng tag có "instrumental, no vocals" và lyrics = "[instrumental]".

Dataset đính kèm (private): jobs.json {"budget_seconds": 1500, "items": [{"key": "<id>", "channel": "...", "mood": "...", "prompt": "...", "seconds": 60}]}
Ra (/kaggle/working): music-<key>.wav, ghi NGAY khi từng bài xong, và results.json cập nhật sau mỗi bài.
Hết `budget_seconds` thì không bắt đầu bài mới và kết thúc bình thường — kernel không bị Kaggle giết, phần đã sinh vẫn lấy được.
Log: mỗi bài một dòng `MTS_MUSIC key=<key> ok=<0|1> sec=<giây tạo>`.
Không có GPU thì in MTS_NO_GPU rồi thoát mã 3; thiếu jobs.json thì MTS_NO_INPUT, mã 4.
"""
import glob
import json
import os
import subprocess
import sys
import time

WORK = "/kaggle/working"
# Ghim commit 1bee4c9f5b43 (15/02/2026, bản main mới nhất lúc kiểm; repo không có tag/release): requirements.txt ở commit này
# để `torch`/`torchaudio`/`torchvision` không ràng buộc phiên bản nên pip giữ torch của image Kaggle, chỉ ghim transformers==4.50.0.
# Đổi commit phải đọc lại pipeline_ace_step.py (save_path, tham số __call__) trước.
ACESTEP_PACKAGE = "git+https://github.com/ace-step/ACE-Step.git@1bee4c9f5b43e30995f8d4d33b3919197ce1bd68"
DEFAULT_SECONDS = 60  # độ dài mặc định của model; > 5 phút mất mạch, bài nền chỉ cần ≥ 40 s để còn chỗ crossfade nối vòng
MIN_SECONDS = 40
MAX_SECONDS = 90
INFER_STEPS = 60
GUIDANCE_SCALE = 15.0
INSTRUMENTAL_TAGS = "instrumental, no vocals"
INSTRUMENTAL_LYRICS = "[instrumental]"
NATIVE_BF16_MIN_CAPABILITY = 8  # T4 (7.5) / P100 (6.0) không có bf16 thật — rơi về float32 + cpu_offload
SEED_BASE = 42


def log(text: str) -> None:
    print(text, flush=True)


def die(mark: str, message: str, code: int) -> None:
    log(f"{mark} {message}")
    sys.exit(code)


def find_jobs() -> str | None:
    found = glob.glob("/kaggle/input/**/jobs.json", recursive=True)
    return found[0] if found else None


def ensure_acestep() -> None:
    try:
        import acestep  # noqa: F401
    except ImportError:
        log("Cài ACE-Step từ GitHub")
        subprocess.run([sys.executable, "-m", "pip", "install", "-q", ACESTEP_PACKAGE], check=True)


def load_pipeline():
    import torch
    from acestep.pipeline_ace_step import ACEStepPipeline

    native_bf16 = torch.cuda.get_device_capability(0)[0] >= NATIVE_BF16_MIN_CAPABILITY
    dtype = "bfloat16" if native_bf16 else "float32"
    log(f"dtype={dtype}")
    # cpu_offload giữ VRAM ~8 GB (README ACE-Step); overlapped_decode chỉ có tác dụng với bài > 48 s.
    return ACEStepPipeline(checkpoint_dir=None, dtype=dtype, torch_compile=False, cpu_offload=True, overlapped_decode=True)


def generate(pipe, item: dict, index: int) -> str:
    seconds = max(MIN_SECONDS, min(MAX_SECONDS, float(item.get("seconds") or DEFAULT_SECONDS)))
    target = os.path.join(WORK, f"music-{item['key']}.wav")
    # save_path là ĐƯỜNG DẪN FILE: pipeline_ace_step.save_wav_file ghi đúng file đó khi nó không phải thư mục có sẵn.
    pipe(
        format="wav",
        audio_duration=seconds,
        prompt=f"{item['prompt']}, {INSTRUMENTAL_TAGS}",
        lyrics=INSTRUMENTAL_LYRICS,
        infer_step=INFER_STEPS,
        guidance_scale=GUIDANCE_SCALE,
        manual_seeds=str(SEED_BASE + index),
        save_path=target,
    )
    return target


def run_item(pipe, item: dict, index: int) -> dict:
    """Sinh một bài; ok chỉ khi file `music-<key>.wav` có thật và không rỗng. Mọi lỗi đều có dòng log MTS_MUSIC kèm lý do."""
    started = time.time()
    key = item["key"]
    try:
        target = generate(pipe, item, index)
        if not (os.path.isfile(target) and os.path.getsize(target) > 0):
            raise FileNotFoundError(f"thiếu file {os.path.basename(target)} sau khi sinh")
        entry = {"key": key, "ok": True, "sec": round(time.time() - started, 1)}
        log(f"MTS_MUSIC key={key} ok=1 sec={entry['sec']:.1f}")
    except Exception as e:  # noqa: BLE001 — 1 bài lỗi không chặn các bài sau (lượt daily sau sinh bù)
        reason = f"{type(e).__name__}: {e}"[:300]
        entry = {"key": key, "ok": False, "error": reason}
        log(f"MTS_MUSIC key={key} ok=0 sec={time.time() - started:.1f} reason={reason}")
    return entry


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
    ensure_acestep()
    pipe = load_pipeline()
    log(f"Nạp ACE-Step: {time.time() - t0:.1f}s")

    budget = float(jobs.get("budget_seconds") or 0)
    results = {"model": "ACE-Step/ACE-Step-v1-3.5B", "items": []}
    for index, item in enumerate(jobs["items"]):
        if budget and time.time() - t0 > budget:
            log(f"Hết ngân sách {budget:.0f}s — dừng, còn {len(jobs['items']) - index} bài để lượt sau")
            break
        entry = run_item(pipe, item, index)
        results["items"].append(entry)
        if not entry["ok"]:
            torch.cuda.empty_cache()
        json.dump(results, open(os.path.join(WORK, "results.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    log(f"Xong {sum(1 for r in results['items'] if r['ok'])}/{len(results['items'])} bài, tổng {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
