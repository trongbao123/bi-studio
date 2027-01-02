import { FICTION_CLAIM } from "@/lib/story/constants/true-life.constant";
import {
  GREETING,
  INVITATIONS,
  MARKUP,
  MAX_REPEATS,
  MAX_SENTENCE_CHARS,
  MIN_REPEAT_CHARS,
  SCRIPT_CHARS,
  SECTION_CHARS,
  SECTION_COUNT,
  SENTENCE_END,
  TRUTH_CLAIM,
} from "./constants/true-life.constant";

/** Một luật: đã vi phạm hay chưa và lời báo lỗi. */
type Check = readonly [isBroken: boolean, problem: string];

/** Lời báo của các luật bị vi phạm. */
function failed(checks: readonly Check[]): string[] {
  const broken = checks.filter(([isBroken]) => isBroken);

  return broken.map(([, problem]) => problem);
}

/** Tách đoạn văn thành từng câu. */
function sentencesOf(text: string): string[] {
  const lines = text.split("\n").map((line) => line.trim());
  const filled = lines.filter((line) => line.length > 0);

  return filled.flatMap((line) => line.split(SENTENCE_END));
}

/** Số câu dài bị lặp quá mức cho phép. */
function repeatedSentences(sections: readonly string[]): number {
  const counts = new Map<string, number>();
  const sentences = sections.flatMap(sentencesOf);
  for (const sentence of sentences) {
    counts.set(sentence, (counts.get(sentence) ?? 0) + 1);
  }
  const isOverused = ([sentence, count]: [string, number]) => {
    const isLong = sentence.length >= MIN_REPEAT_CHARS;

    return isLong && count > MAX_REPEATS;
  };
  const repeated = [...counts].filter(isOverused);

  return repeated.length;
}

/** Có phần sau đọc lại câu của phần mở đầu hay không. */
function isOpeningRetold(sections: readonly string[]): boolean {
  const [opening = "", ...rest] = sections;
  const openingSentences = sentencesOf(opening).filter((sentence) => sentence.length >= MIN_REPEAT_CHARS);
  const laterSentences = rest.flatMap(sentencesOf);
  const later = new Set(laterSentences);

  return openingSentences.some((sentence) => later.has(sentence));
}

/** Lỗi của một phần tại vị trí cho trước (đếm từ 1). */
export function sectionProblems(section: string, position: number): string[] {
  const sentences = sentencesOf(section);
  const isSizeBad = section.length < SECTION_CHARS.min || section.length > SECTION_CHARS.max;
  const hasLongSentence = sentences.some((sentence) => sentence.length > MAX_SENTENCE_CHARS);
  const isGreeting = position === 1 && GREETING.test(section);
  const isClaiming = TRUTH_CLAIM.test(section) || FICTION_CLAIM.test(section);
  const problems = failed([
    [isSizeBad, `dài ${section.length} ký tự, cần ${SECTION_CHARS.min}-${SECTION_CHARS.max}`],
    [hasLongSentence, `có câu dài hơn ${MAX_SENTENCE_CHARS} ký tự`],
    [isGreeting, "mở đầu bằng lời chào, phải vào ngay người và việc chính"],
    [isClaiming, "có câu tự nhận chuyện thật, phỏng theo hoặc hư cấu"],
    [MARKUP.test(section), "có dòng tiêu đề hoặc dấu chỉ dẫn trong lời đọc"],
  ]);

  return problems.map((problem) => `Đoạn ${position}: ${problem}`);
}

/** Lỗi nhìn trên nhiều phần; lời mời cuối chỉ xét khi đã đủ tập. */
export function partialProblems(sections: readonly string[], isComplete: boolean): string[] {
  const last = (sections.at(-1) ?? "").toLowerCase();
  const isUninvited = isComplete && !INVITATIONS.every((invitation) => last.includes(invitation));
  const repeated = repeatedSentences(sections);

  return failed([
    [isUninvited, "Phần cuối phải mời người nghe bình luận và đăng ký kênh."],
    [repeated > 0, `Có ${repeated} câu bị lặp quá ${MAX_REPEATS} lần.`],
    [isOpeningRetold(sections), "Phần sau đọc lại câu của phần mở đầu."],
  ]);
}

/** Lời đọc nối liền của cả tập. */
export function joinSections(sections: readonly string[]): string {
  return sections.join("\n\n");
}

/** Lỗi của cả kịch bản. */
export function scriptProblems(sections: readonly string[]): string[] {
  const { length } = joinSections(sections);
  const isCountBad = sections.length < SECTION_COUNT.min || sections.length > SECTION_COUNT.max;
  const isLengthBad = length < SCRIPT_CHARS.min || length > SCRIPT_CHARS.max;
  const whole = failed([
    [isCountBad, `Cả tập có ${sections.length} phần, cần ${SECTION_COUNT.min}-${SECTION_COUNT.max}.`],
    [isLengthBad, `Cả tập dài ${length} ký tự, cần ${SCRIPT_CHARS.min}-${SCRIPT_CHARS.max}.`],
  ]);
  const perSection = sections.flatMap((section, index) => sectionProblems(section, index + 1));

  return [...whole, ...perSection, ...partialProblems(sections, true)];
}
