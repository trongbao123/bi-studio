import { MS_PER_HOUR, VN_OFFSET_HOURS } from "../home/constants/home.constant";
import { POINT_MAX_CHARS, WEEKDAY_NAMES } from "./constants/scene.constant";

const SCORE_PATTERN = /\b\d{1,2}\s*[-–—]\s*\d{1,2}\b/g;
const DANGLING_END = /[\s,;:–—-]+$/;
const SENTENCE_END = /(?<=[.!?…])\s+/;
const ELLIPSIS = "…";

/** Có chữ số dạng tỉ số trong chữ. */
export function hasScoreText(text: string): boolean {
  return text.search(SCORE_PATTERN) >= 0;
}

/** Bỏ chữ số dạng tỉ số; trên hình chỉ thẻ tỉ số lấy từ FPL mới được ghi tỉ số. */
export function withoutScores(text: string): string {
  const stripped = text.replace(SCORE_PATTERN, "");
  const tidy = stripped.replace(/\s+/g, " ").replace(/ ([,.!?;:])/g, "$1");

  return tidy.replace(DANGLING_END, "").trim();
}

function cutAtWord(text: string): string {
  if (text.length <= POINT_MAX_CHARS) {
    return text;
  }

  const head = text.slice(0, POINT_MAX_CHARS);
  const space = head.lastIndexOf(" ");
  const cut = space > 0 ? space : POINT_MAX_CHARS;
  const clipped = head.slice(0, cut).replace(DANGLING_END, "");

  return `${clipped}${ELLIPSIS}`;
}

const TITLE_CLAUSES = /\s*[,:;–—]\s*|\s+-\s+/;
const SHORT_TITLE_MIN_WORDS = 3;
const SHORT_TITLE_MAX_WORDS = 6;

function isShortClause(clause: string): boolean {
  const count = clause.split(/\s+/).filter(Boolean).length;

  return count >= SHORT_TITLE_MIN_WORDS && count <= SHORT_TITLE_MAX_WORDS;
}

/**
 * Tít thumbnail: vế đầu tiên dài 3 tới 6 từ của tít kịch bản.
 *
 * @remarks Chỉ lấy trọn một vế, không cắt giữa vế, để không đổi nghĩa; không có vế nào vừa thì giữ cả tít.
 */
export function shortTitle(title: string): string {
  const clauses = withoutScores(title).split(TITLE_CLAUSES);
  const short = clauses.find(isShortClause);

  return short ?? withoutScores(title);
}

/** Các câu của một đoạn lời đọc. */
export function narrationSentences(text: string): string[] {
  const parts = text.split(SENTENCE_END);
  const trimmed = parts.map((part) => part.trim());

  return trimmed.filter(Boolean);
}

/** Một ý ngắn để hiện trên hình: câu trọn đầu tiên đủ ngắn, không có thì cắt ở ranh giới từ. */
export function keyPoint(text: string): string {
  const clean = withoutScores(text);
  const sentences = narrationSentences(clean);
  const whole = sentences.find((sentence) => sentence.length <= POINT_MAX_CHARS && /[.!?…]$/.test(sentence));

  return whole ?? cutAtWord(clean);
}

const pad = (value: number) => String(value).padStart(2, "0");

/** `2026-12-23` thành `Thứ Tư, 23/12/2026`. */
export function bulletinDate(date: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  const [year, month, dayOfMonth] = date.split("-");
  const weekday = WEEKDAY_NAMES[day.getUTCDay()];

  return `${weekday}, ${dayOfMonth}/${month}/${year}`;
}

/** Ngày đá theo giờ VN, ví dụ `22/12`. */
export function dayText(kickoff: Date): string {
  const [, day] = kickoffText(kickoff).split(" · ");

  return day;
}

/** Giờ đá theo giờ VN, ví dụ `02:30 · 24/12`. */
export function kickoffText(kickoff: Date): string {
  const shifted = kickoff.getTime() + VN_OFFSET_HOURS * MS_PER_HOUR;
  const local = new Date(shifted);
  const time = `${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`;
  const day = `${pad(local.getUTCDate())}/${pad(local.getUTCMonth() + 1)}`;

  return `${time} · ${day}`;
}
