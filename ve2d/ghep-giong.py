"""python ghep-giong.py <ke-hoach.json> <thư mục khúc>: nối các khúc thành giọng cả tập.

Ra ở thư mục hiện tại: giong.flac, phu-de.ass, env.json (độ mở miệng từng khung), moc.json (độ dài, mốc đoạn, khoảng dừng,
khúc nên nghe lại).
"""
import json
import re
import sys
from pathlib import Path

import numpy as np
import soundfile as sf

SAMPLE_RATE = 48000
FPS = 24
CLIP_GAP, SECTION_GAP, LEAD_IN, TAIL = 0.38, 1.5, 0.8, 6.0
SILENCE_LEVEL, KEEP_BEFORE, KEEP_AFTER = 0.006, 0.04, 0.12
MAX_LINE_CHARS, SHORT_LINE_CHARS, MERGED_LINE_CHARS = 78, 9, 70
# Dòng ngắn vẫn cần thời gian đọc, nên mỗi dòng được cộng thêm phần cố định này khi chia giờ theo độ dài chữ.
LINE_WEIGHT_CHARS = 3
LAST_LINE_HOLD = 0.2
VOICED_LEVEL, LOUD_PERCENTILE, MOUTH_DECAY = 0.01, 90, 0.6
ASS_HEADER = """[Script Info]
PlayResX: 1920
PlayResY: 1080
WrapStyle: 0
[V4+ Styles]
Format: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding
Style: C,Be Vietnam Pro,54,&H00FFFFFF,&H00FFFFFF,&H00101010,&H90000000,-1,0,0,0,100,100,0,0,1,4,2,2,220,220,70,1
Style: K,Be Vietnam Pro,34,&H50E8F4FF,&H00FFFFFF,&H60101010,&H90000000,-1,0,0,0,100,100,1,0,1,2,0,9,60,60,45,1
[Events]
Format: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text
"""


def split_line(sentence: str) -> list[str]:
    """Câu dài ngắt ở dấu phẩy gần giữa nhất, không có thì ở khoảng trắng."""
    if len(sentence) <= MAX_LINE_CHARS:
        return [sentence]

    middle = len(sentence) / 2
    commas = [found.end() for found in re.finditer(r",\s", sentence) if middle / 2 < found.end() < middle * 1.5]
    breaks = commas or [found.end() for found in re.finditer(r"\s", sentence)]

    if not breaks:
        return [sentence]

    cut = min(breaks, key=lambda place: abs(place - middle))
    head = sentence[:cut].strip()
    tail = sentence[cut:].strip()
    head_lines = split_line(head)
    tail_lines = split_line(tail)
    lines = head_lines + tail_lines

    return lines


def caption_lines(text: str) -> list[str]:
    """Chia lời thành dòng phụ đề; mẩu cụt gộp vào dòng cạnh để chữ không chớp."""
    plain = re.sub(r"[{}\\]", "", text)
    sentences = re.split(r"(?<=[.!?…:;])\s+", plain)
    lines: list[str] = []

    for sentence in sentences:
        for piece in split_line(sentence):
            is_short = lines and min(len(piece), len(lines[-1])) < SHORT_LINE_CHARS

            if is_short and len(lines[-1]) + len(piece) < MERGED_LINE_CHARS:
                lines[-1] += f" {piece}"
            else:
                lines.append(piece)

    return lines


def trimmed(audio: np.ndarray) -> np.ndarray:
    loudness = np.abs(audio)
    voiced = np.flatnonzero(loudness > SILENCE_LEVEL)

    if not len(voiced):
        raise ValueError("khúc câm")

    lead = int(KEEP_BEFORE * SAMPLE_RATE)
    start = max(0, voiced[0] - lead)
    end = voiced[-1] + int(KEEP_AFTER * SAMPLE_RATE)
    speech = audio[start:end]

    return speech


def timestamp(seconds: float) -> str:
    total = round(seconds * 100)
    hours = total // 360000
    minutes = total // 6000 % 60
    whole_seconds = total // 100 % 60
    hundredths = total % 100
    stamp = f"{hours}:{minutes:02d}:{whole_seconds:02d}.{hundredths:02d}"

    return stamp


class Narration:
    """Giọng cả tập đang được nối dần."""

    def __init__(self) -> None:
        self.parts: list[np.ndarray] = []
        self.samples = 0
        self.captions: list[tuple[float, float, str]] = []

    @property
    def seconds(self) -> float:
        elapsed = self.samples / SAMPLE_RATE

        return elapsed

    def add(self, audio: np.ndarray) -> None:
        self.parts.append(audio)
        self.samples += len(audio)

    def pause(self, seconds: float) -> None:
        length = round(seconds * SAMPLE_RATE)
        silence = np.zeros(length, np.float32)
        self.add(silence)

    def speak(self, audio: np.ndarray, text: str) -> None:
        lines = caption_lines(text)
        weights = [len(line) + LINE_WEIGHT_CHARS for line in lines]
        start, length = self.seconds, len(audio) / SAMPLE_RATE

        for line, weight in zip(lines, weights):
            end = start + length * weight / sum(weights)
            self.captions.append((start, end, line))
            start = end

        last_start, last_end, last_line = self.captions[-1]
        self.captions[-1] = (last_start, last_end + LAST_LINE_HOLD, last_line)
        self.add(audio)


def mouth_levels(voice: np.ndarray, seconds: float) -> list[float]:
    """Độ to từng khung hình, 0 tới 1, để miệng nhân vật mở theo tiếng."""
    frames, step = int(seconds * FPS) + 2, SAMPLE_RATE // FPS
    needed = frames * step
    shortage = needed - len(voice)
    missing = max(0, shortage)
    padded = np.pad(voice, (0, missing))[:needed].reshape(frames, step)
    squares = padded ** 2
    level = np.sqrt(squares.mean(1))
    voiced = level[level > VOICED_LEVEL]
    loud = np.percentile(voiced, LOUD_PERCENTILE)
    relative = level / loud
    clipped = np.clip(relative, 0, 1)
    previous = np.roll(clipped, 1)
    faded = MOUTH_DECAY * previous
    smoothed = np.maximum(clipped, faded)
    levels = [round(float(value), 2) for value in smoothed]

    return levels


def main() -> None:
    plan = Path(sys.argv[1]).read_text("utf-8")
    clips = json.loads(plan)["clips"]
    folder = Path(sys.argv[2])
    problems = {}

    for file in folder.glob("nghe-*.json"):
        report = file.read_text("utf-8")
        problems.update(json.loads(report))

    narration, marks, doubts, section = Narration(), [], [], 0
    narration.pause(LEAD_IN)

    for clip in clips:
        if clip["section"] != section:
            if section:
                narration.pause(SECTION_GAP - CLIP_GAP)

            section = clip["section"]
            opened_at = round(narration.seconds, 2)
            marks.append({"doan": section, "a": opened_at})

        if "pauseSeconds" in clip:
            paused_at = round(narration.seconds, 2)
            marks.append({"dung": clip["pauseSeconds"], "a": paused_at})
            narration.pause(clip["pauseSeconds"])
            continue

        if clip["id"] in problems:
            doubted_at = round(narration.seconds, 2)
            doubts.append({"id": clip["id"], "a": doubted_at, "loi": problems[clip["id"]]})

        source = folder / f"{clip['id']}.flac"
        audio, _ = sf.read(source, dtype="float32")
        speech = trimmed(audio)
        narration.speak(speech, clip["text"])
        narration.pause(CLIP_GAP)

    narration.pause(TAIL)

    seconds = round(narration.seconds, 2)
    length = round(seconds * SAMPLE_RATE)
    voice = np.concatenate(narration.parts)[:length]
    sf.write("giong.flac", voice, SAMPLE_RATE, subtype="PCM_16")
    closing = timestamp(seconds)
    brand = f"Dialogue: 0,0:00:00.00,{closing},K,,0,0,0,,Trinh Thám Nửa Đêm\n"
    entries = []

    for start, end, line in narration.captions:
        opens = timestamp(start)
        closes = timestamp(end)
        entries.append(f"Dialogue: 0,{opens},{closes},C,,0,0,0,,{line}\n")

    subtitles = ASS_HEADER + brand + "".join(entries)
    Path("phu-de.ass").write_text(subtitles, "utf-8-sig")
    levels = mouth_levels(voice, seconds)
    envelope = json.dumps(levels)
    Path("env.json").write_text(envelope, "utf-8")
    summary = json.dumps({"het": seconds, "moc": marks, "nghe": doubts}, ensure_ascii=False)
    Path("moc.json").write_text(summary, "utf-8")
    print(f"dài {seconds} giây, {len(narration.captions)} dòng phụ đề, {len(doubts)} khúc nên nghe lại")


if __name__ == "__main__":
    main()
