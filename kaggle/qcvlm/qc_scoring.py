"""Chấm điểm thuần (không GPU, không I/O) cho kernel QC AI trên Kaggle — chạy và test được ở máy local.

Kernel `run.py` import file này từ dataset đính kèm. Mọi điểm 0–100; tiêu chí không đo được trả None (không bịa).
"""
from __future__ import annotations

import json
import re
import sys
import unicodedata
from statistics import median

WER_PERFECT = 0.10  # Whisper tiếng Việt lệch ~10% so với kịch bản dù đọc đúng — dưới ngưỡng này vẫn tính 100.
WER_FAILED = 0.60
OFFSET_OK_SECONDS = 0.4
OFFSET_BAD_SECONDS = 3.0
CUE_MATCH_WORDS = 3
CUE_SEARCH_SECONDS = 6.0
PENALTY_MAJOR = 25
PENALTY_MINOR = 10
BLACK_LUMA = 10.0
BLACK_STDDEV = 6.0
MAX_BAD_CHUNK_RATIO = 0.5
VLM_NOTE_LIMIT = 300
BAD_OUTPUT_LOG_CHARS = 300
SCORE_MAX = 100
CHUNK_PROMPT_KEY = "qc.chunk"
NO_NARRATION_TEXT = "(không có lời kể)"
CONTEXT_PROMPT_CHARS = 500
PLACEHOLDER = re.compile(r"\{\{(\w+)\}\}", re.ASCII)
CRITERIA = ("visualMatch", "pacing", "characterConsistency", "voice", "musicSfx", "retentionRisk", "subtitles", "technical")


def clamp_score(value: float) -> int:
    return int(round(max(0.0, min(float(SCORE_MAX), value))))


def normalize_words(text: str) -> list[str]:
    """NFC, thường hoá, bỏ dấu câu (giữ dấu thanh tiếng Việt), tách từ."""
    folded = unicodedata.normalize("NFC", text).lower()
    return re.findall(r"[\w]+", folded, flags=re.UNICODE)


def last_edit_row(reference: list[str], hypothesis: list[str], first_row: list[int]) -> list[int]:
    """Hàng cuối bảng Levenshtein theo từ; `first_row` quyết định có phạt từ thừa ở đầu hypothesis hay không."""
    previous = first_row
    for i, ref_word in enumerate(reference, start=1):
        current = [i]
        for j, hyp_word in enumerate(hypothesis, start=1):
            cost = 0 if ref_word == hyp_word else 1
            current.append(min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost))
        previous = current

    return previous


def word_error_rate(reference: list[str], hypothesis: list[str]) -> float:
    """Levenshtein trên từ / số từ tham chiếu; tham chiếu rỗng → 0 (không có gì để sai)."""
    if not reference:
        return 0.0

    distance = last_edit_row(reference, hypothesis, list(range(len(hypothesis) + 1)))[-1]

    return distance / len(reference)


def substring_error_rate(reference: list[str], hypothesis: list[str]) -> float:
    """WER của tham chiếu so với đoạn liền nhau khớp nhất trong hypothesis — từ thừa ở hai đầu không bị tính.

    Dùng cho WER cục bộ từng cue: cửa sổ ASR nới ±1 s luôn lẫn từ của câu bên cạnh, tính chúng là lỗi chèn
    sẽ báo "đọc sai" cho mọi câu ngắn đọc đúng. Tham chiếu rỗng → 0."""
    if not reference:
        return 0.0

    best_distance = min(last_edit_row(reference, hypothesis, [0] * (len(hypothesis) + 1)))

    return best_distance / len(reference)


def wer_to_score(wer: float) -> int:
    """≤ WER_PERFECT → 100, ≥ WER_FAILED → 0, tuyến tính ở giữa."""
    if wer <= WER_PERFECT:
        return SCORE_MAX
    if wer >= WER_FAILED:
        return 0
    return clamp_score(SCORE_MAX * (WER_FAILED - wer) / (WER_FAILED - WER_PERFECT))


def offset_to_score(offset_seconds: float) -> int:
    """Độ lệch tuyệt đối phụ đề so với tiếng: ≤ OFFSET_OK → 100, ≥ OFFSET_BAD → 0."""
    magnitude = abs(offset_seconds)
    if magnitude <= OFFSET_OK_SECONDS:
        return SCORE_MAX
    if magnitude >= OFFSET_BAD_SECONDS:
        return 0
    return clamp_score(SCORE_MAX * (OFFSET_BAD_SECONDS - magnitude) / (OFFSET_BAD_SECONDS - OFFSET_OK_SECONDS))


def asr_text_between(asr_words: list[dict], start: float, end: float) -> list[str]:
    """Từ ASR có điểm giữa nằm trong [start, end]."""
    return [word["word"] for word in asr_words if start <= (word["start"] + word["end"]) / 2 <= end]


def cue_offset(cue: dict, asr_words: list[dict]) -> float | None:
    """Giây ASR bắt đầu nói câu này trừ giây phụ đề hiện — tìm n từ đầu của cue gần cue.start nhất; không thấy → None."""
    head = normalize_words(cue["text"])[:CUE_MATCH_WORDS]
    if len(head) < CUE_MATCH_WORDS:
        return None
    spoken = [(word["start"], normalize_words(word["word"])) for word in asr_words]
    flat = [(start, token) for start, tokens in spoken for token in tokens]
    best: float | None = None
    for index in range(len(flat) - CUE_MATCH_WORDS + 1):
        if [token for _, token in flat[index:index + CUE_MATCH_WORDS]] != head:
            continue
        offset = flat[index][0] - cue["start"]
        if abs(offset) <= CUE_SEARCH_SECONDS and (best is None or abs(offset) < abs(best)):
            best = offset
    return best


def score_voice_and_subtitles(cues: list[dict], asr_words: list[dict]) -> dict:
    """voice = ASR nghe được có khớp lời kể kịch bản không (WER toàn đoạn); subtitles = độ lệch giờ cue↔tiếng.

    Trả {"voice", "subtitleTiming", "wer", "medianOffset", "badCues"} — `badCues` là cue có WER cục bộ ≥ 0.5 hoặc lệch ≥ 1,5 s,
    để kernel ghi issue có mốc giây."""
    if not cues or not asr_words:
        return {"voice": None, "subtitleTiming": None, "wer": None, "medianOffset": None, "badCues": []}
    reference = [word for cue in cues for word in normalize_words(cue["text"])]
    hypothesis = [word for item in asr_words for word in normalize_words(item["word"])]
    wer = word_error_rate(reference, hypothesis)
    offsets, bad = [], []
    for cue in cues:
        local = [word for item in asr_text_between(asr_words, cue["start"] - 1.0, cue["end"] + 1.0) for word in normalize_words(item)]
        local_wer = substring_error_rate(normalize_words(cue["text"]), local)
        offset = cue_offset(cue, asr_words)
        if offset is not None:
            offsets.append(offset)
        if local_wer >= 0.5 or (offset is not None and abs(offset) >= 1.5):
            bad.append({"cue": cue, "wer": round(local_wer, 2), "offset": offset, "heard": " ".join(local)})
    typical = median(offsets) if offsets else None
    return {
        "voice": wer_to_score(wer),
        "subtitleTiming": offset_to_score(typical) if typical is not None else None,
        "wer": round(wer, 3),
        "medianOffset": None if typical is None else round(typical, 2),
        "badCues": bad,
    }


def chunk_scores_from_defects(defects: list[dict]) -> dict:
    """Điểm từng tiêu chí của MỘT cụm khung hình: 100 trừ mỗi lỗi major/minor mà VLM nêu (không tin điểm số VLM tự cho — luôn cao)."""
    scores = {criterion: SCORE_MAX for criterion in CRITERIA}
    for defect in defects:
        criterion = defect.get("criterion")
        if criterion not in scores:
            continue
        scores[criterion] -= PENALTY_MAJOR if defect.get("severity") == "major" else PENALTY_MINOR
    return {criterion: clamp_score(value) for criterion, value in scores.items()}


def merge_chunk_scores(chunks: list[dict]) -> dict:
    """Trung bình điểm cụm theo tiêu chí; kéo xuống theo cụm tệ nhất (50/50) để một đoạn hỏng nặng không bị pha loãng."""
    merged = {}
    for criterion in CRITERIA:
        values = [chunk[criterion] for chunk in chunks if chunk.get(criterion) is not None]
        merged[criterion] = clamp_score(0.5 * sum(values) / len(values) + 0.5 * min(values)) if values else None
    return merged


def extract_json_object(text: str) -> dict | None:
    """Lấy object JSON đầu tiên trong đầu ra của VLM (có thể kèm rào ```json); hỏng → None."""
    start = text.find("{")
    if start < 0:
        return None
    depth = 0
    for index in range(start, len(text)):
        depth += {"{": 1, "}": -1}.get(text[index], 0)
        if depth == 0:
            try:
                parsed = json.loads(text[start:index + 1])
            except json.JSONDecodeError:
                return None
            return parsed if isinstance(parsed, dict) else None
    return None


def looks_like_fp16_garbage(text: str) -> bool:
    """fp16 tràn số trên T4 thường ra chuỗi rỗng hoặc toàn '!' — đầu ra như vậy không dùng được."""
    stripped = text.strip()
    return not stripped or re.fullmatch(r"[!\s]+", stripped) is not None


class PromptMissing(Exception):
    """jobs.json không mang template prompt mà kernel cần."""


def render_template(template: str, variables: dict) -> str:
    """Thay `{{ten}}` bằng giá trị trong một lượt (không diễn giải lại giá trị); thiếu hoặc thừa biến → ValueError.

    Cú pháp trùng `renderTemplate` ở src/lib/prompts/render.ts: tên chỉ gồm chữ/số/gạch dưới ASCII, `{{` lẻ giữ nguyên."""
    used = list(dict.fromkeys(PLACEHOLDER.findall(template)))
    missing = [name for name in used if name not in variables]
    extra = [name for name in variables if name not in used]

    if missing:
        raise ValueError(f"thiếu biến cho template: {', '.join(missing)}")
    if extra:
        raise ValueError(f"biến thừa so với template: {', '.join(extra)}")

    pick_value = lambda match: variables[match.group(1)]
    rendered = PLACEHOLDER.sub(pick_value, template)

    return rendered


def chunk_template(jobs: dict) -> str:
    """Template prompt của một cụm khung hình trong jobs.json; thiếu → PromptMissing (không có bản dự phòng trong mã)."""
    template = (jobs.get("prompts") or {}).get(CHUNK_PROMPT_KEY)
    if not isinstance(template, str) or not template:
        raise PromptMissing(f"jobs.json thiếu prompts.{CHUNK_PROMPT_KEY}")

    return template


def chunk_prompt(o: dict, template: str) -> str:
    """Render template cụm khung hình; số/chuỗi đã định dạng ở đây, câu chữ nằm trong template."""
    narration = o["narration"] or NO_NARRATION_TEXT

    context = o["context"][:CONTEXT_PROMPT_CHARS]
    variables = {"count": str(o["count"]), "step": str(o["step"]), "t0": f"{o['t0']:.0f}", "t1": f"{o['t1']:.0f}", "narration": narration, "context": context}
    prompt = render_template(template, variables)

    return prompt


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


def review_frames(window: dict, step: int, chunk_size: int, paths: list[str], stats: list[dict], infer, asr: dict, template: str) -> dict:
    """Tính điểm cùng một cửa sổ từ các khung và lời đọc đã lấy được; infer nhận các khung theo đúng thứ tự thời gian."""
    duration = float(window["to"] - window["from"])
    issues = black_frame_issues(stats, step, duration)
    chunk_scores, bad_chunks = [], 0
    for begin in range(0, len(paths), chunk_size):
        batch = paths[begin:begin + chunk_size]
        t0 = begin * step
        labels = [f"Khung {i + 1} (giây {t0 + i * step}):" for i in range(len(batch))]
        prompt = chunk_prompt({"count": len(batch), "step": step, "t0": t0, "t1": t0 + len(batch) * step, "narration": narration_between(window["cues"], t0, t0 + len(batch) * step), "context": window["context"]}, template)
        text = infer(batch, prompt, labels)
        parsed = extract_json_object(text)
        if parsed is None or not isinstance(parsed.get("defects"), list) or any(type(parsed.get(key)) is not bool for key in ("has_people", "has_subtitles")):
            bad_chunks += 1
            print(f"MTS_VLM_BAD id={window['id']} t0={t0} raw={text[:BAD_OUTPUT_LOG_CHARS]!r}", file=sys.stderr)
            continue
        defects = [d for d in parsed.get("defects", []) if isinstance(d, dict)]
        issues += defects_to_issues(defects, t0, step, duration)
        scores = chunk_scores_from_defects(defects)
        if not parsed.get("has_people"):
            scores["characterConsistency"] = None
        if not parsed.get("has_subtitles"):
            scores["subtitles"] = None
        chunk_scores.append(scores)
    chunks_total = (len(paths) + chunk_size - 1) // chunk_size
    if chunks_total == 0 or bad_chunks / chunks_total > MAX_BAD_CHUNK_RATIO or not chunk_scores:
        raise ValueError(f"MTS_VLM_FAILED id={window['id']} bad={bad_chunks}/{chunks_total}")
    merged = merge_chunk_scores(chunk_scores)
    for stat_issue in [i for i in issues if i["criterion"] == "technical" and i["note"].startswith("Khung hình gần như đen")]:
        merged["technical"] = clamp_score(merged["technical"] - PENALTY_MAJOR)
    return {"scores": finish_scores(merged, window, asr, issues), "issues": issues,
            "stats": {"frames": len(paths), "chunks": chunks_total, "badChunks": bad_chunks}}


def finish_scores(merged: dict, window: dict, asr: dict, issues: list[dict]) -> dict:
    """Ghép điểm VLM với điểm ASR; musicSfx để null; retentionRisk suy từ pacing + visualMatch (ghi rõ trong báo cáo, không phải số đo riêng)."""
    scores = dict(merged)
    scores["musicSfx"] = None
    speech = score_voice_and_subtitles(window["cues"], asr["words"]) if asr["words"] else None
    scores["voice"] = speech["voice"] if speech else None
    timing = speech["subtitleTiming"] if speech else None
    vlm_subtitles = scores["subtitles"]
    parts = [value for value in (timing, vlm_subtitles) if value is not None]
    scores["subtitles"] = clamp_score(sum(parts) / len(parts)) if parts else None
    if speech:
        issues += speech_issues(speech, window)
    base = [value for value in (scores["pacing"], scores["visualMatch"]) if value is not None]
    scores["retentionRisk"] = clamp_score(sum(base) / len(base)) if base else None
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
