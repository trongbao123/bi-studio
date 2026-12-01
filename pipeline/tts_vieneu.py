"""Tiến trình đọc giọng VieNeu-TTS (pipeline/tts-vieneu.ts gọi). Nạp model 1 lần rồi nhận việc qua stdin.

Mỗi dòng vào: {"text": "...", "out": "/đường/dẫn.wav", "voice": "Đức Trí"}
Mỗi dòng ra:  {"ok": true, "retries": n} hoặc {"ok": false, "error": "..."}
Dòng đầu tiên in ra khi model sẵn sàng: {"ready": true, "voices": [...]}

Tự chia văn bản theo câu thành khúc ngắn và ĐO từng khúc: VieNeu (sinh âm thanh tuần tự) đôi khi lặp cụm từ / kéo lê / nuốt chữ —
khúc nào lệch xa tốc độ bình thường (~0,072–0,085 giây/ký tự, đo 29/11/2026) thì đọc lại với độ ngẫu nhiên thấp hơn.
"""
import json
import os
import re
import sys

import numpy as np
import soundfile as sf

SAMPLE_RATE = 48000
CHUNK_CHARS = 220  # dưới trần 256 ký tự/khúc của VieNeu → mình quyết chỗ cắt (đúng ranh giới câu)
SENTENCE_GAP_S = 0.18  # ngừng giữa hai khúc (đã ở ranh giới câu)
FADE_S = 0.008  # vuốt đầu/cuối khúc chống tiếng "tách" khi nối
SLOW_LIMIT = 0.13  # giây/ký tự: trên mức này = lặp/kéo lê
FAST_LIMIT = 0.04  # giây/ký tự: dưới mức này = nuốt chữ
MIN_CHECK_CHARS = 30  # khúc quá ngắn thì tỉ lệ dao động mạnh — không xét
ATTEMPTS = ((0.6, 1.3), (0.5, 1.35), (0.4, 1.4))  # (temperature, repetition_penalty) từng lượt


def chunks_of(text: str) -> list[str]:
    """Gom câu thành khúc ≤ CHUNK_CHARS; câu dài hơn thì cắt ở dấu phẩy/khoảng trắng gần nhất."""
    out: list[str] = []
    current = ""
    for sentence in re.split(r"(?<=[.!?…])\s+", text.strip()):
        pieces = [sentence]
        while len(pieces[-1]) > CHUNK_CHARS:
            long = pieces.pop()
            cut = max(long.rfind(", ", 0, CHUNK_CHARS), long.rfind(" ", 0, CHUNK_CHARS))
            cut = cut if cut > 40 else CHUNK_CHARS
            pieces += [long[:cut + 1].strip(), long[cut + 1:].strip()]
        for piece in pieces:
            if current and len(current) + 1 + len(piece) > CHUNK_CHARS:
                out.append(current)
                current = piece
            else:
                current = f"{current} {piece}".strip()
    if current:
        out.append(current)
    return [c for c in out if re.search(r"\w", c)]


def plausible(seconds: float, chars: int) -> bool:
    if chars < MIN_CHECK_CHARS:
        return seconds > 0.2
    rate = seconds / chars
    return FAST_LIMIT <= rate <= SLOW_LIMIT


def faded(audio: np.ndarray) -> np.ndarray:
    n = min(int(FADE_S * SAMPLE_RATE), len(audio) // 2)
    if n:
        ramp = np.linspace(0.0, 1.0, n, dtype=audio.dtype)
        audio = audio.copy()
        audio[:n] *= ramp
        audio[-n:] *= ramp[::-1]
    return audio


def voice_id(presets, name: str):
    """Nhãn có dạng "⭐ Đức Trí — Nam · Nam · Phong cách đọc truyện" → khớp theo tên."""
    for label, vid in presets:
        if label.replace("⭐", "").strip().split(" — ")[0] == name:
            return vid
    raise ValueError(f"không có giọng '{name}'")


def speak_chunk(tts, chunk: str, voice) -> tuple[np.ndarray, int]:
    best = None
    for retry, (temperature, penalty) in enumerate(ATTEMPTS):
        audio = np.asarray(tts.infer(chunk, voice=voice, temperature=temperature, repetition_penalty=penalty), dtype=np.float32)
        if plausible(len(audio) / SAMPLE_RATE, len(chunk)):
            return audio, retry
        # Giữ bản gần tốc độ chuẩn nhất phòng khi cả ba lượt đều lệch.
        score = abs(len(audio) / SAMPLE_RATE / max(len(chunk), 1) - 0.078)
        if best is None or score < best[0]:
            best = (score, audio)
    return best[1], len(ATTEMPTS)


def speak_text(tts, voice, text: str) -> tuple[np.ndarray, int]:
    """Đọc cả `text` (chia khúc theo câu, nối bằng khoảng ngừng) → (âm thanh 48 kHz, số lượt đọc lại)."""
    gap = np.zeros(int(SENTENCE_GAP_S * SAMPLE_RATE), dtype=np.float32)
    parts: list[np.ndarray] = []
    retries = 0
    for chunk in chunks_of(text):
        audio, used = speak_chunk(tts, chunk, voice)
        retries += used
        if parts:
            parts.append(gap)
        parts.append(faded(audio))
    if not parts:
        raise ValueError("văn bản không có chữ để đọc")
    return np.concatenate(parts), retries


def load_model(device: str, threads: int = 0):
    from vieneu import Vieneu

    return Vieneu(device=device, threads=threads) if device == "cpu" else Vieneu(device=device)


def main() -> None:
    try:
        device = os.environ.get("VIENEU_DEVICE", "auto")
        tts = load_model(device, int(os.environ.get("VIENEU_THREADS", "0")))
        presets = list(tts.list_preset_voices())
    except Exception as e:  # noqa: BLE001 — báo lỗi nạp model cho phía Node để quay về ivoi/Gemini
        print(json.dumps({"ready": False, "error": f"{type(e).__name__}: {e}"}), flush=True)
        return
    print(json.dumps({"ready": True, "voices": [label for label, _ in presets]}, ensure_ascii=False), flush=True)

    for line in sys.stdin:
        if not line.strip():
            continue
        try:
            job = json.loads(line)
            audio, retries = speak_text(tts, voice_id(presets, job["voice"]), job["text"])
            partial = job["out"] + ".tmp.wav"
            sf.write(partial, audio, SAMPLE_RATE, subtype="PCM_16")
            os.replace(partial, job["out"])
            print(json.dumps({"ok": True, "retries": retries}), flush=True)
        except Exception as e:  # noqa: BLE001
            print(json.dumps({"ok": False, "error": f"{type(e).__name__}: {e}"}, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
