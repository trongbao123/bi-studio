"""python thu-giong.py <ke-hoach.json> <máy> <tổng máy> <thư mục ra>: thu phần khúc của một máy và nghe lại từng khúc.

Ra: <mã khúc>.flac và nghe-<máy>.json (mã khúc → lỗi còn lại sau ba lần thu). Log chỉ có mã khúc và số đo,
không in lời: Actions của repo công khai.
"""
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))

import soundfile as sf  # noqa: E402
import tts_vieneu  # noqa: E402
from faster_whisper import WhisperModel  # noqa: E402

from nghe_lai import Take, best_take, listening_problem, match_ratio  # noqa: E402

VOICE = "Quốc Tuấn"
LISTENER = "large-v3-turbo"


def main() -> None:
    plan_file, machine, machines, out_dir = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), Path(sys.argv[4])
    out_dir.mkdir(parents=True, exist_ok=True)
    clips = [clip for clip in json.loads(Path(plan_file).read_text("utf-8"))["clips"] if "spoken" in clip]
    threads = os.cpu_count() or 1
    reader = tts_vieneu.load_model("cpu", threads)
    voice = tts_vieneu.voice_id(reader.list_preset_voices(), VOICE)
    listener = WhisperModel(LISTENER, device="cpu", compute_type="int8", cpu_threads=threads)
    problems: dict[str, str] = {}

    for clip in clips[machine::machines]:
        spoken, target = clip["spoken"], out_dir / f"{clip['id']}.flac"

        def record() -> Take:
            audio, _ = tts_vieneu.speak_text(reader, voice, spoken)
            sf.write(target, audio, tts_vieneu.SAMPLE_RATE, subtype="PCM_16")
            segments, _ = listener.transcribe(str(target), language="vi", beam_size=5, condition_on_previous_text=False)
            heard = " ".join(segment.text.strip() for segment in segments)

            return Take(audio, listening_problem(spoken, heard), match_ratio(spoken, heard))

        take = best_take(record)
        sf.write(target, take.audio, tts_vieneu.SAMPLE_RATE, subtype="PCM_16")
        if take.problem:
            problems[clip["id"]] = take.problem
        verdict = "cần nghe lại" if take.problem else "đạt"
        print(clip["id"], f"{len(take.audio) / tts_vieneu.SAMPLE_RATE:.2f} giây", verdict, flush=True)

    (out_dir / f"nghe-{machine}.json").write_text(json.dumps(problems, ensure_ascii=False), "utf-8")


if __name__ == "__main__":
    main()
