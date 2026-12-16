import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { PromptPackError } from "@/lib/prompts/errors";
import { promptList, promptText } from "@/lib/prompts/store";
import { OpeningStyle } from "./enums/OpeningStyle.enum";
import { RivalBodySample } from "./enums/RivalBodySample.enum";
import { LIFE_READING_CHARS_PER_SECOND } from "./life-opening-style";

/** Bốn kiểu mở của đối thủ, cùng thứ tự với khoá life.rival_opening_rules. */
export const RIVAL_OPENING_STYLES = [OpeningStyle.RIVAL_QUOTE, OpeningStyle.RIVAL_CHANNEL_QUESTION, OpeningStyle.RIVAL_SHOCK_SUMMARY, OpeningStyle.RIVAL_REFLECTION] as const;

/** Loại mẫu trong khoá life.rival_samples: kiểu mở hoặc loại mẫu thân truyện. */
type RivalSampleKind = OpeningStyle | RivalBodySample;

/** Thứ tự mẫu trong khoá life.rival_samples: bốn kiểu mở rồi mẫu thân truyện và mẫu mời giữa truyện. */
export const RIVAL_SAMPLE_ORDER: readonly RivalSampleKind[] = [...RIVAL_OPENING_STYLES, RivalBodySample.BODY, RivalBodySample.BODY_CTA];

/** Tập kiểu mở của đối thủ để tra O(1). */
const RIVAL_STYLE_SET: ReadonlySet<OpeningStyle | null | undefined> = new Set(RIVAL_OPENING_STYLES);

/** Nối các mẫu thân truyện trong prompt. */
const BODY_SAMPLE_JOINER = "\n\n";

/** Đối thủ cho nghe xung đột trong ~75 giây đầu. */
export const LIFE_RIVAL_OPENING_SECONDS = 75;

/** Số ký tự đọc được trong LIFE_RIVAL_OPENING_SECONDS giây. */
export const LIFE_RIVAL_OPENING_CHARS = LIFE_RIVAL_OPENING_SECONDS * LIFE_READING_CHARS_PER_SECOND;

/** Câu thoại của kiểu thoại gắt nằm ngay đầu truyện. */
export const RIVAL_QUOTE_WINDOW_CHARS = 200;

/** Câu hỏi khán giả của kiểu chào kênh nằm trong ~45 giây đầu. */
const RIVAL_QUESTION_SECONDS = 45;

/** Số ký tự đọc được trong RIVAL_QUESTION_SECONDS giây. */
export const RIVAL_QUESTION_WINDOW_CHARS = RIVAL_QUESTION_SECONDS * LIFE_READING_CHARS_PER_SECOND;

/** Dấu mở thoại: ngoặc kép, ngoặc « » hoặc dòng mở bằng gạch thoại. */
export const SPEECH_START = /[“"«]|(?:^|\n)\s*[—–-]\s*\S/u;

/** Cách gọi khán giả: câu hỏi của kiểu chào kênh phải hướng tới họ. */
export const AUDIENCE_TERM = /(?<!\p{L})(?:quý\s+(?:vị|cô|bác)|cô\s+bác|anh\s+chị(?!\s+em))(?!\p{L})/iu;

/** Dấu câu hỏi. */
export const QUESTION_MARK = "?";

/** Có phải kiểu mở của đối thủ không. */
export function isRivalOpeningStyle(style: OpeningStyle | null | undefined): boolean {
  return RIVAL_STYLE_SET.has(style);
}

/** Kiểu mở của chương số `chapterNumber`: xoay theo số chương nên hai chương liền nhau luôn khác kiểu. */
export function lifeOpeningStyleFor(chapterNumber: number): OpeningStyle {
  const count = RIVAL_OPENING_STYLES.length;
  const whole = Number.isFinite(chapterNumber) ? Math.trunc(chapterNumber) : 0;
  const index = ((whole % count) + count) % count;

  return RIVAL_OPENING_STYLES[index];
}

/** Văn mẫu của một loại; thiếu loại được giao thì báo lỗi nêu tên loại. */
export function lifeRivalSample(kind: RivalSampleKind): string {
  const index = RIVAL_SAMPLE_ORDER.indexOf(kind);
  const sample = promptList(LifePromptKey.RivalSamples)[index];
  if (sample === undefined) {
    throw new PromptPackError(`Thiếu mẫu ${kind} (vị trí ${index}) trong ${LifePromptKey.RivalSamples}.`, { missing: [`${LifePromptKey.RivalSamples}#${kind}`] });
  }

  return sample;
}

/** Mẫu thân truyện và mời giữa truyện đưa vào system prompt Writer. */
export function lifeRivalBodySamples(): string {
  const kinds = [RivalBodySample.BODY, RivalBodySample.BODY_CTA];
  const samples = kinds.map(lifeRivalSample);

  return samples.join(BODY_SAMPLE_JOINER);
}

/** Khối YÊU CẦU MỞ ĐẦU của chương: luật và mẫu đúng kiểu được giao theo số chương. */
export function lifeRivalOpeningBlock(chapterNumber: number): string {
  const style = lifeOpeningStyleFor(chapterNumber);
  const rules = promptList(LifePromptKey.RivalOpeningRules);
  const ruleIndex = RIVAL_OPENING_STYLES.indexOf(style as (typeof RIVAL_OPENING_STYLES)[number]);
  const openingRule = rules[ruleIndex];
  if (openingRule === undefined) {
    throw new PromptPackError(`Thiếu luật mở ${style} (vị trí ${ruleIndex}) trong ${LifePromptKey.RivalOpeningRules}.`, { missing: [`${LifePromptKey.RivalOpeningRules}#${style}`] });
  }

  const openingSample = lifeRivalSample(style);

  return promptText(LifePromptKey.RivalOpeningBlock, { openingRule, openingSample });
}

/** Bằng chứng máy cho kiểu mở: kiểu thoại gắt cần thoại ở đầu, kiểu chào kênh cần câu hỏi khán giả; hai kiểu còn lại do Doctor chấm. */
export function rivalOpeningEvidenceIssues(style: OpeningStyle, opening: string): string[] {
  if (style === OpeningStyle.RIVAL_QUOTE) {
    const hasSpeech = SPEECH_START.test(opening.slice(0, RIVAL_QUOTE_WINDOW_CHARS));

    return hasSpeech ? [] : [promptText(LifePromptKey.OpeningIssueRivalQuote)];
  }
  if (style === OpeningStyle.RIVAL_CHANNEL_QUESTION) {
    const head = opening.slice(0, RIVAL_QUESTION_WINDOW_CHARS);
    const hasQuestion = head.includes(QUESTION_MARK) && AUDIENCE_TERM.test(head);

    return hasQuestion ? [] : [promptText(LifePromptKey.OpeningIssueRivalQuestion)];
  }

  return [];
}
