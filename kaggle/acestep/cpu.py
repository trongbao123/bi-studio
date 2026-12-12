"""ACE-Step v1 CPU/bfloat16, 4 threads, 16 steps, instrumental. Apache-2.0 code + weights.

Pinned upstream pipeline selects CPU when CUDA is unavailable; bf16 keeps the
3.5B transformer weights near 7 GB (float32 ~13 GB, does not fit 16 GB; opt in with MUSIC_CPU_DTYPE=float32).
Track time on 4vCPU is not benchmarked on a runner; GNU timeout includes setup/downloads and returns to the library.
Sources: github.com/ace-step/ACE-Step/tree/1bee4c9f5b43e30995f8d4d33b3919197ce1bd68
and huggingface.co/ACE-Step/ACE-Step-v1-3.5B (checked 2026-12-11).
"""
import json
import os
import sys
import time

import run as music

MODEL_REVISION = "82cd0d7b6322bd28cd4e830fe675ddb6180ce36c"
CPU_INFER_STEPS = 16
CPU_THREADS = 4


def run_jobs(pipe, jobs):
    """A completed track is retained even when a later track fails or the deadline nears.

    `deadline_epoch` is the wall-clock kill time of the outer GNU timeout (setup included), so a track is
    started only when the slowest finished one would still fit before it.
    """
    longest = 0.0
    for index, item in enumerate(jobs["items"]):
        track_started = time.time()
        if track_started + longest >= jobs["deadline_epoch"]:
            break
        partial_item = {**item, "key": f"{item['key']}.partial"}
        entry = music.run_item(pipe, partial_item, index)
        if not entry["ok"]:
            break
        os.replace(os.path.join(music.WORK, f"music-{item['key']}.partial.wav"),
                   os.path.join(music.WORK, f"music-{item['key']}.wav"))
        longest = max(longest, time.time() - track_started)


def cpu_dtype():
    """bfloat16 by default: float32 weights (~13 GB transformer alone) do not fit a 16 GB runner; float32 is opt-in for bigger hosts."""
    return "float32" if os.environ.get("MUSIC_CPU_DTYPE") == "float32" else "bfloat16"


def log_cpu_features():
    """Log whether the CPU has native bf16 so a slow run can be explained from the job log."""
    try:
        with open("/proc/cpuinfo", encoding="utf-8") as info:
            flags = {flag for line in info if line.startswith("flags") for flag in line.split(":", 1)[1].split()}
    except OSError:
        return
    print(f"MTS_CPU bf16_native={int(bool(flags & {'avx512_bf16', 'amx_bf16'}))} avx512f={int('avx512f' in flags)}", flush=True)


def main():
    import torch
    from huggingface_hub import snapshot_download
    from acestep.pipeline_ace_step import ACEStepPipeline

    torch.set_num_threads(CPU_THREADS)
    jobs = json.load(open(sys.argv[1], encoding="utf-8"))
    music.WORK = sys.argv[2]
    music.INFER_STEPS = CPU_INFER_STEPS
    checkpoint = snapshot_download("ACE-Step/ACE-Step-v1-3.5B", revision=MODEL_REVISION)
    log_cpu_features()
    pipe = ACEStepPipeline(checkpoint_dir=checkpoint, dtype=cpu_dtype(), torch_compile=False,
                           cpu_offload=False, overlapped_decode=True)
    if pipe.device.type != "cpu":
        raise RuntimeError("Music fallback requires CPU")
    run_jobs(pipe, jobs)


if __name__ == "__main__":
    main()
