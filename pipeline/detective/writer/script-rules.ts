import { unreadableWords } from "../script-plan";

/** Số đoạn của một tập. */
export const SECTION_COUNT = { min: 48, max: 52 } as const;

/** 64.500 ký tự là mức các tập đã dựng vừa qua một tiếng; máy kiểm giọng đòi đủ 3.600 giây. */
export const SCRIPT_CHARS = { min: 64_500, max: 80_000 } as const;
const SECTION_CHARS = { min: 850, max: 1900 } as const;
const MAX_SENTENCE_CHARS = 200;
const MAX_HEADING_CHARS = 60;
const MAX_PAUSES = 16;
/** Câu ngắn hơn mức này được nhắc lại thoải mái, vd "Không có ai." */
const MIN_REPEAT_CHARS = 40;
const MAX_REPEATS = 3;
/** Nhiều từ không phải tiếng Việt, viết thường, đứng liền nhau là câu chưa dịch chứ không phải tên riêng. */
const UNTRANSLATED = /(?<!\p{L})\p{Ll}+(?:\s+\p{Ll}+){3,}/gu;
const MIN_FOREIGN_SHARE = 0.5;

const PAUSE_LINE = /^\[DỪNG [23] GIÂY\]$/;
const ANY_PAUSE = /\[[^\]]*\]/g;
const FORBIDDEN_SIGNS = /["“”'‘’«»#*_()[\]{}<>;/\\–—]/u;
const SENTENCE_END = /(?<=[.!?…])\s+/;
/** Lời người dẫn nhận truyện là thật; câu phủ định và lời nhân vật hỏi nhau thì không tính. */
const TRUE_STORY_CLAIM = /(?:đây là|dựa trên|dựa theo)(?:\s+(?!không)\p{L}+){1,7}\s+có thật|câu chuyện có thật|(?:chuyện|án) này(?: là)? có thật|(?<!không phải(?: là)?(?: một)?(?: vụ)? )án có thật/iu;
const GREETING = "Đây là Trinh Thám Nửa Đêm";
const INVITATIONS = ["bình luận", "đăng ký"] as const;

/** Một đoạn kịch bản do AI viết. */
export interface ScriptSection {
  /** Tiêu đề đoạn, không kèm số. */
  tieuDe: string;
  /** Lời kể, mỗi ý một dòng. */
  loi: string;
}

type Check = readonly [isBroken: boolean, problem: string];

function linesOf(text: string): string[] {
  const lines = text.split("\n").map((line) => line.trim());

  return lines.filter(Boolean);
}

function spokenLines({ loi }: ScriptSection): string[] {
  const lines = linesOf(loi);

  return lines.filter((line) => !PAUSE_LINE.test(line));
}

function sentencesOf(section: ScriptSection): string[] {
  const lines = spokenLines(section);

  return lines.flatMap((line) => line.split(SENTENCE_END));
}

function failed(checks: readonly Check[]): string[] {
  const broken = checks.filter(([isBroken]) => isBroken);

  return broken.map(([, problem]) => problem);
}

function isForeign(phrase: string): boolean {
  const words = phrase.split(/\s+/);
  const foreign = unreadableWords(phrase, {});
  const hits = words.filter((word) => foreign.includes(word)).length;
  const share = hits / words.length;

  return share >= MIN_FOREIGN_SHARE;
}

/**
 * Chấm một đoạn theo khuôn máy thu giọng và lối kể của kênh.
 * @param section - đoạn cần chấm
 * @param position - số thứ tự đoạn, từ 1
 * @returns các lỗi, rỗng là đạt
 */
export function sectionProblems(section: ScriptSection, position: number): string[] {
  const { tieuDe, loi } = section;
  const spoken = spokenLines(section).join("\n");
  const badPause = (spoken.match(ANY_PAUSE) ?? []).at(0);
  const badSign = FORBIDDEN_SIGNS.exec(spoken)?.at(0);
  const longest = sentencesOf(section).find((sentence) => sentence.length > MAX_SENTENCE_CHARS);
  const foreign = (spoken.match(UNTRANSLATED) ?? []).find(isForeign);
  const longestChars = longest?.length;
  const isHeadingBad =!tieuDe.trim() || tieuDe.length > MAX_HEADING_CHARS || /^\s*\d|[#\n.]/.test(tieuDe);
  const problems = failed([
    [isHeadingBad, `tiêu đề phải dưới ${MAX_HEADING_CHARS} ký tự, không mở bằng số, không có dấu chấm hay dấu thăng`],
    [loi.length < SECTION_CHARS.min, `quá ngắn: ${loi.length} ký tự, cần ít nhất ${SECTION_CHARS.min}`],
    [loi.length > SECTION_CHARS.max, `quá dài: ${loi.length} ký tự, tối đa ${SECTION_CHARS.max}`],
    [Boolean(badPause), `chỗ nghỉ ${badPause} sai, chỉ dùng [DỪNG 2 GIÂY] hoặc [DỪNG 3 GIÂY] trên dòng riêng`],
    [Boolean(badSign) && !badPause, `có ký tự máy không đọc được: ${badSign}`],
    [Boolean(longest), `có câu dài ${longestChars} ký tự, tối đa ${MAX_SENTENCE_CHARS}: "${longest}"`],
    [Boolean(foreign), `còn tiếng nước ngoài chưa dịch: "${foreign}"`],
    [TRUE_STORY_CLAIM.test(loi), "đây là tiểu thuyết, không được nói là chuyện hay án có thật"],
  ]);

  return problems.map((problem) => `Đoạn ${position}: ${problem}`);
}

function repeatedSentences(sections: readonly ScriptSection[]): string[] {
  const counts = new Map<string, number>();
  for (const sentence of sections.flatMap(sentencesOf)) {
    const count = counts.get(sentence) ?? 0;
    counts.set(sentence, count + 1);
  }

  const repeated = [...counts].filter(([sentence, count]) => sentence.length >= MIN_REPEAT_CHARS && count > MAX_REPEATS);

  return repeated.map(([sentence]) => sentence);
}

/**
 * Chấm các luật của cả tập trên phần đã viết, để AI sửa ngay ở lô gây lỗi thay vì chờ tới cuối.
 * @param sections - các đoạn từ đầu tập tới đoạn mới nhất
 * @param isComplete - đã có đoạn cuối chưa
 * @returns các lỗi, rỗng là đạt
 */
export function partialProblems(sections: readonly ScriptSection[], isComplete: boolean): string[] {
  const script = joinSections(sections);
  const opening = sections.at(0)?.loi ?? "";
  const ending = sections.at(-1)?.loi.toLowerCase() ?? "";
  const pauses = (script.match(ANY_PAUSE) ?? []).length;
  const repeated = repeatedSentences(sections);
  const isInvitationMissing = INVITATIONS.some((word) => !ending.includes(word));

  const checks: readonly Check[] = [
    [!opening.includes(GREETING), `Đoạn 1 thiếu lời chào "${GREETING}"`],
    [isComplete && isInvitationMissing, "Đoạn cuối phải mời bình luận và đăng ký"],
    [pauses > MAX_PAUSES, `Tính từ đầu tập có ${pauses} chỗ nghỉ, tối đa ${MAX_PAUSES}`],
    [repeated.length > 0, `Câu lặp quá ${MAX_REPEATS} lần trong tập: ${repeated.join(" | ")}`],
  ];

  return failed(checks);
}

/**
 * Chấm trọn kịch bản: từng đoạn, số đoạn, độ dài và các luật của cả tập.
 * @param sections - các đoạn theo thứ tự
 * @returns các lỗi, rỗng là đạt
 */
export function scriptProblems(sections: readonly ScriptSection[]): string[] {
  const { length } = joinSections(sections);
  const isCountBad = sections.length < SECTION_COUNT.min || sections.length > SECTION_COUNT.max;
  const sizes = failed([
    [isCountBad, `Có ${sections.length} đoạn, cần ${SECTION_COUNT.min} tới ${SECTION_COUNT.max} đoạn`],
    [length < SCRIPT_CHARS.min, `Cả tập ${length} ký tự, cần ít nhất ${SCRIPT_CHARS.min} mới đủ một tiếng`],
    [length > SCRIPT_CHARS.max, `Cả tập ${length} ký tự, tối đa ${SCRIPT_CHARS.max}`],
  ]);
  const bySection = sections.flatMap((section, index) => sectionProblems(section, index + 1));
  const overall = partialProblems(sections, true);

  return [...bySection, ...sizes, ...overall];
}

function blockOf({ tieuDe, loi }: ScriptSection, index: number): string {
  const position = index + 1;
  const heading = tieuDe.trim().toUpperCase();
  const body = linesOf(loi).join("\n");

  return `# ${position}. ${heading}\n${body}`;
}

/**
 * Ghép các đoạn thành kịch bản đúng khuôn máy thu giọng nhận.
 * @param sections - các đoạn theo thứ tự
 * @returns kịch bản, mỗi đoạn mở bằng "# n. TIÊU ĐỀ"
 */
export function joinSections(sections: readonly ScriptSection[]): string {
  const blocks = sections.map(blockOf);

  return blocks.join("\n\n");
}
