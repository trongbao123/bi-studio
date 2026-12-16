import { LIFE_NARRATION_DIALOGUE_OPENER, LIFE_NARRATION_MAX_DIALOGUE_RATIO, LIFE_NARRATION_MAX_DIALOGUE_RUN, LIFE_NARRATION_MAX_RUN_ISSUES, LIFE_NARRATION_MIN_REFLECTION_WORDS, LIFE_NARRATION_MIN_STORY_WORDS, LIFE_NARRATION_PERCENT } from "./constants/life-narration.constant";
import type { ScriptIssue } from "./editor";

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
 * có chuỗi thoại liền quá dài, kết truyện không phải đoạn chiêm nghiệm của người dẫn. Truyện ngắn không bị chấm.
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
