"""Nghe lại một khúc giọng và báo khi máy đọc lặp cụm từ hoặc nuốt chữ."""
import difflib
import re
from collections.abc import Callable
from typing import Any, NamedTuple

DIGITS = "không một hai ba bốn năm sáu bảy tám chín".split()
MIN_REPEAT_WORDS = 2
MAX_REPEAT_WORDS = 12
MIN_MISSING_WORDS = 3
MAX_READABLE_DIGITS = 4
MAX_TAKES = 3


class Take(NamedTuple):
    """Một lần thu: âm thanh, lỗi nghe được (None là đạt) và độ khớp với lời."""

    audio: Any
    problem: str | None
    match: float


def words_below_hundred(amount: int) -> str:
    tens, ones = divmod(amount, 10)
    if tens == 0:
        unit = DIGITS[ones]

        return unit

    head = "mười" if tens == 1 else f"{DIGITS[tens]} mươi"
    if ones == 0:
        return head

    takes_mot = ones == 1 and tens > 1
    if takes_mot:
        with_mot = f"{head} mốt"

        return with_mot

    tail = "lăm" if ones == 5 else DIGITS[ones]
    spoken = f"{head} {tail}"

    return spoken


def number_words(digits: str) -> str:
    """Đọc số tối đa bốn chữ số; dài hơn thì đọc rời từng số vì chỉ dùng để đếm từ."""
    if len(digits) > MAX_READABLE_DIGITS:
        names = [DIGITS[int(digit)] for digit in digits]
        one_by_one = " ".join(names)

        return one_by_one

    amount = int(digits)
    thousands, rest = divmod(amount, 1000)
    hundreds, low = divmod(rest, 100)
    parts = [f"{DIGITS[thousands]} nghìn"] if thousands else []

    needs_hundreds = hundreds or (thousands and low)
    if needs_hundreds:
        parts.append(f"{DIGITS[hundreds]} trăm")

    needs_low = low or not parts
    if needs_low:
        link = "lẻ " if parts and low < 10 else ""
        low_words = words_below_hundred(low)
        parts.append(link + low_words)

    spoken = " ".join(parts)

    return spoken


def spoken_words(text: str) -> list[str]:
    lowered = text.lower()
    joined = re.sub(r"(?<=\d)\.(?=\d{3}\b)", "", lowered)
    spelled = re.sub(r"\d+", lambda match: f" {number_words(match[0])} ", joined)

    return re.findall(r"\w+(?:-\w+)*", spelled)


def repeated_phrases(words: list[str]) -> dict[int, str]:
    """Cụm từ đứng liền ngay sau chính nó, theo số từ của cụm."""
    found: dict[int, str] = {}
    for size in range(MIN_REPEAT_WORDS, MAX_REPEAT_WORDS + 1):
        for start in range(len(words) - 2 * size + 1):
            phrase = words[start:start + size]
            if phrase == words[start + size:start + 2 * size]:
                joined = " ".join(phrase)
                found.setdefault(size, joined)

    return found


def match_ratio(spoken: str, heard: str) -> float:
    """Tỉ lệ từ khớp, chỉ dùng để chọn bản đỡ tệ nhất giữa các lần thu cùng một khúc."""
    expected, actual = spoken_words(spoken), spoken_words(heard)
    matcher = difflib.SequenceMatcher(None, expected, actual, autojunk=False)
    ratio = matcher.ratio()

    return ratio


def listening_problem(spoken: str, heard: str) -> str | None:
    """So lời giao đọc với lời máy nghe được; tên riêng phiên âm nối gạch tính là một từ.

    Trả câu mô tả lỗi, hoặc None khi khúc dùng được.
    """
    expected, actual = spoken_words(spoken), spoken_words(heard)
    # Máy nghe viết rời tên phiên âm, nên lời gốc cũng tách gạch nối khi tìm chỗ cố ý lặp.
    unhyphenated = spoken.replace("-", " ")
    intended_words = spoken_words(unhyphenated)
    intended = repeated_phrases(intended_words)
    heard_repeats = repeated_phrases(actual)
    unintended = (phrase for size, phrase in heard_repeats.items() if size not in intended)
    repeated = next(unintended, None)
    if repeated:
        repeat_problem = f"đọc lặp: {repeated}"

        return repeat_problem

    matcher = difflib.SequenceMatcher(None, expected, actual, autojunk=False)
    blocks = matcher.get_opcodes()
    for _, start, end, heard_start, heard_end in blocks:
        missing = (end - start) - (heard_end - heard_start)
        if missing >= MIN_MISSING_WORDS:
            swallowed = " ".join(expected[start:end])
            missing_problem = f"nuốt chữ: {swallowed}"

            return missing_problem

    return None


def best_take(record: Callable[[], Take]) -> Take:
    """Thu tối đa ba lần, dừng ngay khi nghe lại đạt; cả ba đều lỗi thì giữ bản khớp lời nhất."""
    takes: list[Take] = []
    while len(takes) < MAX_TAKES:
        take = record()
        if take.problem is None:
            return take

        takes.append(take)

    closest = max(takes, key=lambda candidate: candidate.match)

    return closest
