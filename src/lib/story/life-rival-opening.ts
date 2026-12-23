import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { PromptPackError } from "@/lib/prompts/errors";
import { promptList, promptText } from "@/lib/prompts/store";
import type { Chapter } from "@/db/schema";
import { OpeningStyle } from "./enums/OpeningStyle.enum";
import { RivalBodySample } from "./enums/RivalBodySample.enum";
import { LIFE_READING_CHARS_PER_SECOND } from "./life-opening-style";
import {
  LIFE_SCENE_GREETING_OPENING, LIFE_SCENE_HOOK_RULE, LIFE_SCENE_OPENING_RULE, LIFE_SCENE_QUOTE_OPENING,
  LIFE_SCENE_REFLECTION_OPENING, LIFE_SCENE_SHOCK_OPENING,
} from "./constants/life-opening.constant";

/** Bốn kiểu mở của đối thủ. */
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

/** Vòng xoay kiểu mở theo số chương: ba kiểu cụ thể là chính, kiểu suy ngẫm chỉ 1 trong 6; hai chương liền nhau (kể cả chỗ nối vòng) luôn khác kiểu. */
const OPENING_STYLE_ROTATION: readonly OpeningStyle[] = [
  OpeningStyle.RIVAL_QUOTE,
  OpeningStyle.RIVAL_CHANNEL_QUESTION,
  OpeningStyle.RIVAL_SHOCK_SUMMARY,
  OpeningStyle.RIVAL_QUOTE,
  OpeningStyle.RIVAL_CHANNEL_QUESTION,
  OpeningStyle.RIVAL_REFLECTION,
];

/** Câu chào kênh của kiểu chào kênh: nằm trước câu thoại gắt, không tính vào cửa sổ biến cố. */
const CHANNEL_GREETING = /Mến\s+chào[^.!?\n]*[.!?]/iu;

/** Câu mời nghe của kiểu suy ngẫm: sau nó mới là giới thiệu nhân vật và biến cố. */
const REFLECTION_INVITATION = /Mời\s+(?:quý\s+vị|quý\s+cô\s+bác|cô\s+bác|các\s+bạn)[^.!?\n]*?nghe[^.!?\n]*[.!?]/iu;

/** Câu dẫn vào truyện của từng kiểu mở (kiểu không có câu dẫn thì vắng khoá). */
const LEAD_IN_BY_STYLE: Readonly<Partial<Record<OpeningStyle, RegExp>>> = {
  [OpeningStyle.RIVAL_CHANNEL_QUESTION]: CHANNEL_GREETING,
  [OpeningStyle.RIVAL_REFLECTION]: REFLECTION_INVITATION,
};

/** Có phải câu chào kênh hoặc câu mời nghe (không mang nội dung truyện) không. */
export function isRivalLeadInSentence(sentence: string): boolean {
  return CHANNEL_GREETING.test(sentence) || REFLECTION_INVITATION.test(sentence);
}

/** Phần thân sau câu dẫn của kiểu mở (chào kênh, mời nghe); kiểu khác hoặc không thấy câu dẫn thì giữ nguyên. */
export function afterRivalLeadIn(body: string, style: OpeningStyle | null | undefined): string {
  const pattern = style ? LEAD_IN_BY_STYLE[style] : undefined;
  const match = pattern?.exec(body);
  if (!match) {
    return body;
  }

  return body.slice(match.index + match[0].length);
}

/** Kiểu mở của chương số `chapterNumber`: xoay theo số chương nên hai chương liền nhau luôn khác kiểu. */
export function lifeOpeningStyleFor(chapterNumber: number): OpeningStyle {
  const count = OPENING_STYLE_ROTATION.length;
  const whole = Number.isFinite(chapterNumber) ? Math.trunc(chapterNumber) : 0;
  const index = ((whole % count) + count) % count;

  return OPENING_STYLE_ROTATION[index];
}

/** Kiểu mở lưu cùng chương: kiểu cổng trả về, không có thì kiểu đã lưu, không có nữa thì kiểu đã giao cho Writer theo số chương (cổng chặn vẫn lưu đúng kiểu đã viết). */
export function storedOpeningStyle(gated: OpeningStyle | null | undefined, chapter: Pick<Chapter, "openingStyle" | "number">): OpeningStyle {
  return gated ?? chapter.openingStyle ?? lifeOpeningStyleFor(chapter.number);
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

const SCENE_OPENING_BY_STYLE: Readonly<Partial<Record<OpeningStyle, string>>> = {
  [OpeningStyle.RIVAL_QUOTE]: LIFE_SCENE_QUOTE_OPENING,
  [OpeningStyle.RIVAL_CHANNEL_QUESTION]: LIFE_SCENE_GREETING_OPENING,
  [OpeningStyle.RIVAL_SHOCK_SUMMARY]: LIFE_SCENE_SHOCK_OPENING,
  [OpeningStyle.RIVAL_REFLECTION]: LIFE_SCENE_REFLECTION_OPENING,
};

/** Cách mở đã khai cho kiểu; kiểu chưa khai thì ném lỗi thay vì in chữ rỗng vào prompt. */
export function sceneOpeningOf(style: OpeningStyle): string {
  const opening = SCENE_OPENING_BY_STYLE[style];
  if (!opening) {
    throw new PromptPackError(`Thiếu cách mở cho kiểu ${style}.`, { missing: [style] });
  }

  return opening;
}

/**
 * Khối YÊU CẦU MỞ ĐẦU của chương: cách mở đúng kiểu được giao theo số chương và luật cảnh xung đột của chủ kênh.
 * Luật mở và đoạn mẫu trong kho còn dặn quay ngược thời gian nên không chèn vào đây.
 */
export function lifeRivalOpeningBlock(chapterNumber: number, storyName: string): string {
  const style = lifeOpeningStyleFor(chapterNumber);
  const header = `YÊU CẦU MỞ ĐẦU của truyện này (dùng đúng kiểu dành cho chương này): ${sceneOpeningOf(style)} ${LIFE_SCENE_HOOK_RULE}`;
  const titleLine = `TÊN TRUYỆN dùng khi mời nghe: ${storyName}. Đọc đúng cụm này, không đọc tiêu đề video. Thân truyện không lặp lại quá 4 chữ liền nhau lấy từ tiêu đề video.`;

  return [header, titleLine, LIFE_SCENE_OPENING_RULE].join("\n");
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
