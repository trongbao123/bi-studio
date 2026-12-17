import { LIFE_NARRATION_DIALOGUE_OPENER, LIFE_NARRATION_MAX_DIALOGUE_RATIO, LIFE_NARRATION_MAX_DIALOGUE_RUN, LIFE_NARRATION_MAX_RUN_ISSUES, LIFE_NARRATION_MIN_REFLECTION_WORDS, LIFE_NARRATION_MIN_STORY_WORDS, LIFE_NARRATION_PERCENT } from "./constants/life-narration.constant";
import { LIFE_ADDRESS_TERMS, LIFE_EMOTION_DECIMALS, LIFE_EMOTION_MIN_ADDRESS_DENSITY, LIFE_EMOTION_MIN_EMOTION_DENSITY, LIFE_EMOTION_MIN_HOOK_DENSITY, LIFE_EMOTION_MIN_QUESTION_DENSITY, LIFE_EMOTION_QUESTION_MARK, LIFE_EMOTION_TERMS, LIFE_EMOTION_WORDS_PER_UNIT, LIFE_HOOK_TERMS } from "./constants/life-emotion.constant";
import type { ScriptIssue } from "./editor";
import { countMatches, termsPattern } from "./life-terms";

/** Số đo giọng kể của một truyện. */
export interface LifeNarrationMeasure {
  /** Tổng số đoạn. */
  paragraphCount: number;
  /** Số đoạn thoại (mở bằng gạch đầu dòng hoặc ngoặc kép). */
  dialogueCount: number;
  /** Tỉ lệ đoạn thoại trên tổng số đoạn; 0 khi không có đoạn nào. */
  dialogueRatio: number;
  /** Số đoạn thoại liền nhau dài nhất. */
  longestDialogueRun: number;
}

/** Mật độ lời kể kiểu radio của một truyện, tính trên 1000 từ. */
export interface LifeEmotionMeasure {
  /** Tổng số từ. */
  wordCount: number;
  /** Từ gọi tên cảm xúc và phẩm chất kẻ gây chuyện. */
  emotionPer1000: number;
  /** Câu hỏi (dấu hỏi). */
  questionPer1000: number;
  /** Cụm móc câu ("nào ngờ", "ai ngờ"…). */
  hookPer1000: number;
  /** Lần người dẫn gọi khán giả ("quý cô bác", "quý vị"…). */
  addressPer1000: number;
}

/** Một chỉ số mật độ cần đạt: cách đọc số đo, ngưỡng và lời sửa. */
interface EmotionRule {
  /** Số đo của truyện. */
  value: number;
  /** Ngưỡng tối thiểu. */
  minimum: number;
  /** Tên chỉ số trong thông báo. */
  label: string;
  /** Cách sửa khi thiếu. */
  fix: string;
}

/** Một chuỗi đoạn thoại liền nhau, chỉ số đoạn 0-based gồm cả hai đầu. */
interface DialogueRun {
  /** Đoạn đầu chuỗi. */
  start: number;
  /** Đoạn cuối chuỗi. */
  end: number;
}

/** Đoạn thoại là đoạn mở bằng gạch đầu dòng hoặc dấu ngoặc kép; lời dẫn có kèm thoại giữa đoạn không tính. */
function isDialogueParagraph(paragraph: string): boolean {
  return LIFE_NARRATION_DIALOGUE_OPENER.test(paragraph);
}

/** Số từ tách theo khoảng trắng. */
function countWords(text: string): number {
  const words = text.trim().split(/\s+/u).filter(Boolean);

  return words.length;
}

/** Biểu thức từ cảm xúc. */
const EMOTION_PATTERN = termsPattern(LIFE_EMOTION_TERMS);

/** Biểu thức móc câu. */
const HOOK_PATTERN = termsPattern(LIFE_HOOK_TERMS);

/** Biểu thức gọi khán giả. */
const ADDRESS_PATTERN = termsPattern(LIFE_ADDRESS_TERMS);

/** Số lần trên 1000 từ; văn rỗng là 0. */
function perThousand(count: number, wordCount: number): number {
  if (!wordCount) {
    return 0;
  }

  return (count * LIFE_EMOTION_WORDS_PER_UNIT) / wordCount;
}

/** Các chuỗi đoạn thoại liền nhau, theo thứ tự xuất hiện. */
function dialogueRuns(paragraphs: readonly string[]): DialogueRun[] {
  const runs: DialogueRun[] = [];
  for (const [index, paragraph] of paragraphs.entries()) {
    if (!isDialogueParagraph(paragraph)) {
      continue;
    }

    const open = runs.at(-1);
    const continuesRun = open !== undefined && open.end === index - 1;
    if (continuesRun) {
      open.end = index;
      continue;
    }

    runs.push({ start: index, end: index });
  }

  return runs;
}

/** Độ dài chuỗi thoại. */
function runLength({ start, end }: DialogueRun): number {
  return end - start + 1;
}

/** Đo tỉ lệ đoạn thoại và chuỗi thoại liền dài nhất. */
export function measureLifeNarration(paragraphs: readonly string[]): LifeNarrationMeasure {
  const paragraphCount = paragraphs.length;
  const dialogueCount = paragraphs.filter(isDialogueParagraph).length;
  const dialogueRatio = paragraphCount ? dialogueCount / paragraphCount : 0;
  const runLengths = dialogueRuns(paragraphs).map(runLength);
  const longestDialogueRun = Math.max(0, ...runLengths);

  return { paragraphCount, dialogueCount, dialogueRatio, longestDialogueRun };
}

/** Đo mật độ từ cảm xúc, câu hỏi, móc câu và lời gọi khán giả trên 1000 từ. */
export function measureLifeEmotion(paragraphs: readonly string[]): LifeEmotionMeasure {
  const text = paragraphs.join(" ").normalize("NFC");
  const wordCount = countWords(text);
  const emotionPer1000 = perThousand(countMatches(text, EMOTION_PATTERN), wordCount);
  const questionPer1000 = perThousand(countMatches(text, LIFE_EMOTION_QUESTION_MARK), wordCount);
  const hookPer1000 = perThousand(countMatches(text, HOOK_PATTERN), wordCount);
  const addressPer1000 = perThousand(countMatches(text, ADDRESS_PATTERN), wordCount);

  return { wordCount, emotionPer1000, questionPer1000, hookPer1000, addressPer1000 };
}

/** Số thập phân kiểu Việt (dấu phẩy). */
function formatDensity(value: number): string {
  return value.toFixed(LIFE_EMOTION_DECIMALS).replace(".", ",");
}

/** Bốn chỉ số radio kèm ngưỡng và cách sửa. */
function emotionRules(measure: LifeEmotionMeasure): EmotionRule[] {
  return [
    { value: measure.emotionPer1000, minimum: LIFE_EMOTION_MIN_EMOTION_DENSITY, label: "từ gọi tên cảm xúc", fix: "để người dẫn nói thẳng cảm xúc (xót xa, uất ức, phẫn nộ, nghẹn ngào, bạc tình, vô ơn…) và gọi tên sự đáng giận của kẻ gây chuyện, không chỉ tả hành động" },
    { value: measure.questionPer1000, minimum: LIFE_EMOTION_MIN_QUESTION_DENSITY, label: "câu hỏi", fix: "thêm câu hỏi tu từ của người dẫn tại các chỗ tức, xót hoặc ngã ba quyết định" },
    { value: measure.hookPer1000, minimum: LIFE_EMOTION_MIN_HOOK_DENSITY, label: "móc câu", fix: "kết mỗi hồi bằng một câu móc kiểu 'Nào ngờ…', 'Ai ngờ…'" },
    { value: measure.addressPer1000, minimum: LIFE_EMOTION_MIN_ADDRESS_DENSITY, label: "lời nói với quý cô bác", fix: "để người dẫn quay sang quý cô bác bình luận và hỏi ý kiến về việc vừa xảy ra" },
  ];
}

/** Số chỗ cần thêm để chỉ số đạt ngưỡng, làm tròn lên. */
function missingCount(rule: EmotionRule, wordCount: number): number {
  const shortfall = rule.minimum - rule.value;
  const missingUnits = (shortfall * wordCount) / LIFE_EMOTION_WORDS_PER_UNIT;

  return Math.ceil(missingUnits);
}

/** Một câu lỗi cho chỉ số dưới ngưỡng, kèm mật độ đo được, ngưỡng và số chỗ cần thêm. */
function emotionIssue(rule: EmotionRule, wordCount: number): string {
  const measured = formatDensity(rule.value);
  const minimum = formatDensity(rule.minimum);
  const missing = missingCount(rule, wordCount);

  return `Thiếu ${rule.label} (mật độ ${measured}/1000 từ, tối thiểu ${minimum}): ${rule.fix}; thêm khoảng ${missing} chỗ rải đều toàn truyện.`;
}

/** Lỗi thiếu chất kể radio, mỗi chỉ số dưới ngưỡng một câu kèm số cần thêm; truyện ngắn không bị chấm. */
export function lifeEmotionIssues(paragraphs: readonly string[]): string[] {
  if (!isGradable(paragraphs)) {
    return [];
  }

  const measure = measureLifeEmotion(paragraphs);
  const lacking = emotionRules(measure).filter(rule => rule.value < rule.minimum);

  return lacking.map(rule => emotionIssue(rule, measure.wordCount));
}

/** Các chuỗi thoại liền vượt giới hạn, dài nhất trước, tối đa LIFE_NARRATION_MAX_RUN_ISSUES chuỗi. */
function overlongRuns(paragraphs: readonly string[]): DialogueRun[] {
  const overlong = dialogueRuns(paragraphs).filter(run => runLength(run) > LIFE_NARRATION_MAX_DIALOGUE_RUN);
  const longestFirst = overlong.sort((left, right) => runLength(right) - runLength(left));

  return longestFirst.slice(0, LIFE_NARRATION_MAX_RUN_ISSUES);
}

/** Truyện đủ dài để chấm giọng kể. */
function isGradable(paragraphs: readonly string[]): boolean {
  const words = countWords(paragraphs.join(" "));

  return words >= LIFE_NARRATION_MIN_STORY_WORDS;
}

/** Đoạn cuối là lời dẫn đủ dài, không phải thoại. */
function hasClosingReflection(paragraphs: readonly string[]): boolean {
  const last = paragraphs.at(-1) ?? "";
  const isNarration = !isDialogueParagraph(last);

  return isNarration && countWords(last) >= LIFE_NARRATION_MIN_REFLECTION_WORDS;
}

/**
 * Lỗi giọng kể của truyện đủ dài, mỗi lỗi một câu kèm cách sửa: thoại quá tỉ lệ cho phép,
 * có chuỗi thoại liền quá dài, lời kể thiếu cảm xúc/câu hỏi/móc câu/lời gọi khán giả so với đối thủ, kết truyện không phải đoạn chiêm nghiệm của người dẫn. Truyện ngắn không bị chấm.
 */
export function lifeNarrationIssues(paragraphs: readonly string[]): string[] {
  if (!isGradable(paragraphs)) {
    return [];
  }

  const issues: string[] = [];
  const { dialogueRatio } = measureLifeNarration(paragraphs);
  if (dialogueRatio > LIFE_NARRATION_MAX_DIALOGUE_RATIO) {
    const percent = Math.round(dialogueRatio * LIFE_NARRATION_PERCENT);
    const limit = Math.round(LIFE_NARRATION_MAX_DIALOGUE_RATIO * LIFE_NARRATION_PERCENT);
    issues.push(`Thoại chiếm ${percent}% số đoạn (tối đa ${limit}%): người dẫn phải kể là chính; chuyển bớt đoạn đối đáp thành lời dẫn tả giác quan, phản ứng, suy nghĩ; câu thoại giữ lại phải kèm người nói và động tác trong cùng đoạn.`);
  }

  const runs = overlongRuns(paragraphs);
  if (runs.length) {
    const ranges = runs.slice(0, 5).map(run => `${run.start}–${run.end}`).join(", ");
    issues.push(`${runs.length} chuỗi quá ${LIFE_NARRATION_MAX_DIALOGUE_RUN} đoạn thoại liền (đoạn ${ranges}): xen lời dẫn kể phản ứng, tiếng động, ánh nhìn; không đối đáp gạch đầu dòng liên tục.`);
  }

  issues.push(...lifeEmotionIssues(paragraphs));

  if (!hasClosingReflection(paragraphs)) {
    issues.push("Kết truyện thiếu đoạn chiêm nghiệm: viết lại đoạn cuối cùng thành MỘT đoạn chiêm nghiệm 150–300 từ của người dẫn, nói với quý cô bác, rút bài học cho người lớn tuổi từ chính số phận trong truyện; không kết lửng bằng chi tiết hay bằng thoại.");
  }

  return issues;
}

/** Góp ý theo đoạn cho từng chuỗi thoại liền quá dài, để Doctor sửa đúng chỗ. */
export function lifeNarrationRunIssues(paragraphs: readonly string[]): ScriptIssue[] {
  if (!isGradable(paragraphs)) {
    return [];
  }

  return overlongRuns(paragraphs).map(run => ({
    para: run.start,
    kind: "pacing" as const,
    note: `[giọng kể] ${runLength(run)} đoạn thoại liền (${run.start}–${run.end}): chuyển thành lời dẫn kể, giữ tối đa ${LIFE_NARRATION_MAX_DIALOGUE_RUN} đoạn thoại liền, mỗi câu thoại kèm người nói và động tác.`,
  }));
}
