"""ACE-Step v1 CPU/bfloat16, 4 threads, 16 steps, instrumental. Apache-2.0 code + weights.

Pinned upstream pipeline selects CPU when CUDA is unavailable; bf16 keeps the
3.5B transformer weights near 7 GB. 60s track estimate: 10–30 minutes on 4vCPU,
not benchmarked; GNU timeout includes setup/downloads and returns to the library.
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


def run_jobs(pipe, jobs, started):
    """A completed track is retained even when a later track fails or budget expires."""
    for index, item in enumerate(jobs["items"]):
        if time.monotonic() - started >= jobs["budget_seconds"]:
            break
        partial_item = {**item, "key": f"{item['key']}.partial"}
        entry = music.run_item(pipe, partial_item, index)
        if not entry["ok"]:
            break
        os.replace(os.path.join(music.WORK, f"music-{item['key']}.partial.wav"),
                   os.path.join(music.WORK, f"music-{item['key']}.wav"))


def mark_assets_ready():
    """Only a complete pinned model snapshot may enter the immutable Actions cache."""
    with open(os.path.join(os.environ["HF_HOME"], "model-ready"), "w", encoding="utf-8") as marker:
        marker.write(MODEL_REVISION)
    if os.environ.get("GITHUB_ENV"):
        with open(os.environ["GITHUB_ENV"], "a", encoding="utf-8") as env:
            env.write("MUSIC_CPU_ASSETS_READY=true\n")


def main():
    import torch
    from huggingface_hub import snapshot_download
    from acestep.pipeline_ace_step import ACEStepPipeline

    started = time.monotonic()
    torch.set_num_threads(CPU_THREADS)
    jobs = json.load(open(sys.argv[1], encoding="utf-8"))
    music.WORK = sys.argv[2]
    music.INFER_STEPS = CPU_INFER_STEPS
    checkpoint = snapshot_download("ACE-Step/ACE-Step-v1-3.5B", revision=MODEL_REVISION)
    mark_assets_ready()
    pipe = ACEStepPipeline(checkpoint_dir=checkpoint, dtype="bfloat16", torch_compile=False,
                           cpu_offload=False, overlapped_decode=True)
    if pipe.device.type != "cpu":
        raise RuntimeError("Music fallback requires CPU")
    run_jobs(pipe, jobs, started)


if __name__ == "__main__":
    main()
