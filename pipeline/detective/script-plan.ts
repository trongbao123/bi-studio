import { spokenNumber } from "./spoken-number";

/** Khúc ngắn hơn mức này thì gộp với câu sau: máy đọc câu cụt nghe giật. */
const MIN_CLIP_CHARS = 45;
const CLIP_ID_DIGITS = 3;
const SECTION_START = /^(?=# )/m;
const HEADING = /^# (?:\d+\.\s*)?(.+)$/;
const PAUSE = /^\[DỪNG (\d+) GIÂY\]$/;
const NUMBER = /\d{1,3}(?:\.\d{3})+|\d+/g;
const LETTERS = /\p{L}+/gu;
const VIETNAMESE_SYLLABLE = /^(?:ngh|ng|nh|ch|gh|gi|kh|ph|qu|th|tr|[bcdđghklmnpqrstvx])?[aăâeêioôơuưyàảãáạằẳẵắặầẩẫấậèẻẽéẹềểễếệìỉĩíịòỏõóọồổỗốộờởỡớợùủũúụừửữứựỳỷỹýỵ]{1,3}(?:ch|ng|nh|[cmnpt])?$/iu;

/** Cách đọc tên nước ngoài: tên trong kịch bản → chữ phiên âm. */
export type Pronunciations = Readonly<Record<string, string>>;

interface ClipPlace {
  /** Mã ba chữ số theo thứ tự trong tập. */
  id: string;
  /** Số thứ tự đoạn, từ 1. */
  section: number;
}

/** Một khúc phải thu giọng. */
export interface SpeechClip extends ClipPlace {
  /** Chữ hiện trên phụ đề. */
  text: string;
  /** Chữ giao cho máy đọc. */
  spoken: string;
}

/** Khoảng dừng cho khán giả suy nghĩ. */
export interface PauseClip extends ClipPlace {
  /** Số giây im lời. */
  pauseSeconds: number;
}

/** Một mẩu của kế hoạch thu. */
export type VoiceClip = SpeechClip | PauseClip;

/** Kế hoạch thu của cả tập. */
export interface VoicePlan {
  /** Tiêu đề các đoạn, theo thứ tự. */
  headings: string[];
  /** Các khúc và khoảng dừng, theo thứ tự. */
  clips: VoiceClip[];
}

/**
 * Phân biệt khúc có lời với khoảng dừng.
 * @param clip - mẩu trong kế hoạch
 * @returns true nếu mẩu có lời phải thu
 */
export const isSpeechClip = (clip: VoiceClip): clip is SpeechClip => "text" in clip;

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function replaceNames(text: string, names: Pronunciations): string {
  const longestFirst = Object.keys(names).sort((left, right) => right.length - left.length);
  if (longestFirst.length === 0) {
    return text;
  }

  const alternatives = longestFirst.map(escapeRegExp).join("|");
  const wholeName = new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternatives})(?![\\p{L}\\p{N}])`, "gu");

  return text.replace(wholeName, (name) => names[name]);
}

/**
 * Đổi tên riêng và số thành chữ máy đọc được.
 * @param text - câu trong kịch bản
 * @param names - cách đọc tên
 * @returns câu giao cho máy đọc
 */
export function spokenText(text: string, names: Pronunciations): string {
  const named = replaceNames(text, names);

  return named.replace(NUMBER, (digits) => {
    const plainDigits = digits.replaceAll(".", "");
    const amount = Number(plainDigits);

    return spokenNumber(amount);
  });
}

/**
 * Tìm từ không đánh vần được theo tiếng Việt và chưa có cách đọc.
 * @param text - câu hoặc cả kịch bản
 * @param names - cách đọc đã có
 * @returns các từ, không trùng, theo thứ tự gặp
 */
export function unreadableWords(text: string, names: Pronunciations): string[] {
  const phonetic = Object.values(names).join(" ");
  const known = new Set(phonetic.match(LETTERS) ?? []);
  const words = replaceNames(text, names).normalize("NFC").match(LETTERS) ?? [];
  const foreign = words.filter((word) => !VIETNAMESE_SYLLABLE.test(word) && !known.has(word));

  return [...new Set(foreign)];
}

type Draft = Omit<SpeechClip, "id"> | Omit<PauseClip, "id">;

function sectionDrafts(lines: readonly string[], section: number, names: Pronunciations): Draft[] {
  const drafts: Draft[] = [];
  let pending = "";
  const speechOf = (text: string): Draft => ({ section, text, spoken: spokenText(text, names) });
  const flush = () => {
    if (pending) {
      drafts.push(speechOf(pending));
    }

    pending = "";
  };

  for (const line of lines) {
    const pause = PAUSE.exec(line);
    if (pause) {
      flush();
      const pauseSeconds = Number(pause[1]);
      drafts.push({ section, pauseSeconds });
      continue;
    }

    pending = `${pending} ${line}`.trim();
    if (pending.length >= MIN_CLIP_CHARS) {
      flush();
    }
  }

  const last = drafts.at(-1);
  const hasTail = Boolean(pending) && last !== undefined;
  if (hasTail && "text" in last) {
    drafts[drafts.length - 1] = speechOf(`${last.text} ${pending}`);

    return drafts;
  }

  flush();

  return drafts;
}

function readSection(block: string, index: number, names: Pronunciations): { heading: string; drafts: Draft[] } {
  const lines = block.split("\n").map((line) => line.trim()).filter(Boolean);
  const [headingLine, ...body] = lines;
  const heading = HEADING.exec(headingLine)?.[1] ?? "";
  const section = index + 1;
  const drafts = sectionDrafts(body, section, names);
  const hasSpeech = drafts.some((draft) => "text" in draft);
  if (!hasSpeech) {
    throw new Error(`Đoạn "${heading}" không có lời.`);
  }

  return { heading, drafts };
}

/**
 * Chia kịch bản đã duyệt thành các khúc thu giọng.
 * @param script - kịch bản, mỗi đoạn mở bằng "# n. TIÊU ĐỀ"
 * @param names - cách đọc tên nước ngoài
 * @returns tiêu đề đoạn và các khúc theo thứ tự
 * @throws Error khi kịch bản trống, thiếu tiêu đề hoặc có đoạn không lời
 */
export function buildVoicePlan(script: string, names: Pronunciations): VoicePlan {
  const normalized = script.replace(/\r\n?/g, "\n").trim();
  if (!normalized) {
    throw new Error("Kịch bản trống.");
  }

  if (!normalized.startsWith("# ")) {
    throw new Error('Kịch bản phải bắt đầu bằng "# 1. TIÊU ĐỀ".');
  }

  const blocks = normalized.split(SECTION_START);
  const sections = blocks.map((block, index) => readSection(block, index, names));
  const headings = sections.map(({ heading }) => heading);
  const drafts = sections.flatMap((section) => section.drafts);
  const clips = drafts.map((draft, index): VoiceClip => ({ id: String(index).padStart(CLIP_ID_DIGITS, "0"), ...draft }));

  return { headings, clips };
}
