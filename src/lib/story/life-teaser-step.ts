import { z } from "zod";
import { QuotaExhaustedError } from "@/lib/ai/gemini";
import type { Ai, Prompt } from "./editor";
import type { LifePromise } from "./life-promise";
import {
  assembleLifeTeaser,
  bodyEventIssues,
  extractTeaserFromBody,
  LIFE_BRIDGE_MAX_CHARS,
  LIFE_BRIDGE_MIN_CHARS,
  LIFE_TEASER_MAX_CHARS,
  LIFE_TEASER_MIN_CHARS,
  lifeTeaserIssues,
  splitLifeTeaser,
} from "./life-teaser";

/** Số lượt viết lại tối đa sau lượt đầu — bằng MAX_REWRITES của biên tập viên mở đầu (editor.ts). */
export const LIFE_TEASER_MAX_REWRITES = 2;

/** Thân truyện dài hơn ngần này ký tự thì chỉ gửi AI phần cuối (nửa sau, nơi cao trào). */
export const LIFE_TEASER_PROMPT_MAX_CHARS = 120000;

/** Độ dài tối đa của đoạn trích AI trả (ký tự) — rộng hơn teaser để máy tự cắt về câu trọn vẹn. */
const EXCERPT_MAX_CHARS = 600;

/** Độ dài tối đa của câu nối AI trả (ký tự) — rộng hơn LIFE_BRIDGE_MAX_CHARS để lỗi độ dài do cổng máy báo cụ thể. */
const BRIDGE_SCHEMA_MAX_CHARS = 400;

/** Số ký tự đầu thân đưa vào prompt để câu nối dẫn đúng vào câu đầu truyện. */
const OPENING_PREVIEW_CHARS = 400;

/** Dòng trống ngăn các đoạn của thân. */
const PARAGRAPH_BREAK = "\n\n";

/** Lỗi khi đoạn trích AI trả không có trong thân hoặc không cắt được câu trọn vẹn. */
const EXCERPT_NOT_IN_BODY_ISSUE = `Đoạn trích không có trong thân hoặc không cắt được câu trọn vẹn ${LIFE_TEASER_MIN_CHARS}–${LIFE_TEASER_MAX_CHARS} ký tự — trích NGUYÊN VĂN từ thân, đừng viết lại.`;

/** Dấu ngăn các lỗi trong lý do chặn cổng. */
const ISSUE_SEPARATOR = " | ";

/** Nhiệt độ lượt chọn teaser: thấp để trích đúng nguyên văn. */
const TEASER_TEMPERATURE = 0.4;

/** Job AI của lượt chọn teaser: cùng nhóm "Mở đầu / hook" trong bảng AI_JOBS. */
const TEASER_JOB = "hook";

/** Kết quả AI trả cho bước teaser: đoạn trích nguyên văn từ thân và câu nối về đầu truyện. */
export const lifeTeaserSchema = z.object({
  excerpt: z.string().min(1).max(EXCERPT_MAX_CHARS).describe(`Trích NGUYÊN VĂN (không sửa chữ) ${LIFE_TEASER_MIN_CHARS}–${LIFE_TEASER_MAX_CHARS} ký tự của cảnh căng nhất trong thân, ở nửa sau truyện`),
  bridge: z.string().min(1).max(BRIDGE_SCHEMA_MAX_CHARS).describe(`Câu nối ${LIFE_BRIDGE_MIN_CHARS}–${LIFE_BRIDGE_MAX_CHARS} ký tự đưa người nghe từ đoạn trích về đầu truyện`),
});

/** Đầu vào bước gắn teaser. */
export type AttachTeaserInput = {
  /** Content hiện có; nếu đã có teaser cũ thì bị bóc trước khi gắn mới. */
  content: string;
  /** Lời hứa khoá của truyện. */
  promise: LifePromise;
  /** Ngôi kể: true = "tôi", false = ngôi thứ ba, null = chưa rõ. */
  narratorFirstPerson: boolean | null;
  /** AI chọn đoạn trích và viết câu nối. */
  ai: Ai;
};

/** Kết quả gắn teaser: `content` có teaser khi đạt, là nguyên thân khi trượt; `warning` khác null khi trượt hết lượt. */
export type AttachTeaserResult = {
  /** Content sau bước teaser. */
  content: string;
  /** Lý do trượt (tiêu chí + số) để cổng mở đầu chặn; null khi đạt. */
  warning: string | null;
};

/** Một lượt thử: content đã ghép (nếu cắt được teaser) và các lỗi máy còn lại. */
type TeaserAttempt = {
  /** Content ghép của lượt này; rỗng khi AI/cắt teaser thất bại. */
  content: string;
  /** Lỗi cổng máy; rỗng = đạt. */
  issues: string[];
};

/** Dặn câu nối khi truyện kể ngôi "tôi". */
const NARRATOR_LINE_FIRST = 'Truyện kể ngôi thứ nhất: câu nối phải xưng "tôi".';
/** Dặn câu nối khi truyện kể ngôi thứ ba. */
const NARRATOR_LINE_THIRD = 'Truyện kể ngôi thứ ba: câu nối KHÔNG xưng "tôi", gọi nhân vật chính bằng tên/vai như thân truyện.';
/** Dặn câu nối khi dàn ý không nói rõ ngôi kể. */
const NARRATOR_LINE_UNKNOWN = "Giữ đúng ngôi kể của thân truyện.";

/** Câu dặn ngôi kể cho câu nối. */
function narratorInstruction(narratorFirstPerson: boolean | null): string {
  if (narratorFirstPerson === null) {
    return NARRATOR_LINE_UNKNOWN;
  }

  const instruction = narratorFirstPerson ? NARRATOR_LINE_FIRST : NARRATOR_LINE_THIRD;

  return instruction;
}

/** Phần thân gửi AI: cả thân nếu vừa giới hạn, không thì phần cuối bắt đầu ở ranh giới đoạn. */
function promptBody(body: string): string {
  if (body.length <= LIFE_TEASER_PROMPT_MAX_CHARS) {
    return body;
  }

  const tail = body.slice(-LIFE_TEASER_PROMPT_MAX_CHARS);
  const firstBreak = tail.indexOf(PARAGRAPH_BREAK);
  const fromParagraphStart = firstBreak < 0 ? tail : tail.slice(firstBreak + PARAGRAPH_BREAK.length);

  return fromParagraphStart;
}

/** Phần lỗi lượt trước đưa vào prompt thử lại. */
function previousIssuesBlock(issues: readonly string[]): string {
  if (!issues.length) {
    return "";
  }

  const lines = issues.map((issue) => `- ${issue}`).join("\n");

  return `\n\nLƯỢT TRƯỚC CHƯA ĐẠT (máy kiểm), sửa đúng các lỗi này:\n${lines}`;
}

/** Prompt chọn teaser + viết câu nối cho một thân truyện. */
export function lifeTeaserPrompt(body: string, promise: LifePromise, narratorFirstPerson: boolean | null, issues: readonly string[] = []): Prompt {
  const preview = body.slice(0, OPENING_PREVIEW_CHARS);
  const system = "Bạn là biên tập viên kênh truyện audio chuyện đời tiếng Việt: chọn đúng cảnh căng nhất của truyện làm đoạn mở đầu video 20–30 giây, rồi viết câu nối để người nghe quay về đầu truyện mà không bị lạc.";
  const prompt = `LỜI HỨA ĐÃ KHOÁ (tiêu đề video, thumbnail và cảnh mở phải cùng một lời hứa):
- Tiêu đề: ${promise.title}
- Cảnh tiêu đề hứa: ${promise.scene}
- Vai vế: ${promise.roles.join(", ") || "(không rõ)"}

THÂN TRUYỆN (đã viết xong):
${promptBody(body)}

NHIỆM VỤ — trả JSON { excerpt, bridge }:
1. excerpt: trích NGUYÊN VĂN, không sửa một chữ nào, ${LIFE_TEASER_MIN_CHARS}–${LIFE_TEASER_MAX_CHARS} ký tự (đọc ~20–30 giây) của cảnh căng nhất đúng lời hứa của tiêu đề, nằm ở NỬA SAU thân truyện (không lấy đoạn mở đầu). Phải có thoại hoặc hành động xung đột ngay những câu đầu và nhắc vai vế của lời hứa. Lấy trọn câu, không cắt giữa câu, không tự thêm câu.
2. bridge: ${LIFE_BRIDGE_MIN_CHARS}–${LIFE_BRIDGE_MAX_CHARS} ký tự, MỘT hoặc hai câu của người kể đưa người nghe từ cảnh vừa nghe về ĐẦU truyện: có mốc thời gian hoặc nhân quả rõ (vd "để hiểu vì sao…", "phải kể lại từ…", "năm đó…"), giọng người kể liền mạch với thân truyện, KHÔNG thoại, không spoil kết. Câu nối phải dẫn tự nhiên vào đoạn mở đầu thân truyện: "${preview}…" ${narratorInstruction(narratorFirstPerson)}${previousIssuesBlock(issues)}`;

  return { system, prompt };
}

/** Lượt thử thất bại với một lỗi, chưa có content ghép. */
function failedAttempt(issue: string): TeaserAttempt {
  return { content: "", issues: [issue] };
}

/** Câu trả lời của AI hoặc lỗi của lượt nếu AI hỏng (khác hết quota). */
type TeaserReplyOutcome = { reply: z.infer<typeof lifeTeaserSchema>; failure: null } | { reply: null; failure: string };

/** Hỏi AI một lượt; lỗi AI (không phải hết quota) thành `failure` của lượt thay vì ném. */
async function askForTeaser(o: AttachTeaserInput, request: Prompt): Promise<TeaserReplyOutcome> {
  try {
    const reply = await o.ai.generateJson({ ...request, schema: lifeTeaserSchema, temperature: TEASER_TEMPERATURE, tier: "quality", job: TEASER_JOB });

    return { reply, failure: null };
  } catch (error) {
    if (error instanceof QuotaExhaustedError) {
      throw error;
    }

    const detail = error instanceof Error ? error.message.slice(0, 160) : String(error);
    console.warn("⚠ Bước teaser: AI lỗi:", detail);

    return { reply: null, failure: `AI lỗi khi chọn teaser (${detail})` };
  }
}

/** Một lượt thử: gọi AI, cắt teaser nguyên văn từ thân, ghép và chấm C1–C4. */
async function attemptTeaser(o: AttachTeaserInput, body: string, issues: readonly string[]): Promise<TeaserAttempt> {
  const request = lifeTeaserPrompt(body, o.promise, o.narratorFirstPerson, issues);
  const asked = await askForTeaser(o, request);
  if (!asked.reply) {
    return failedAttempt(asked.failure);
  }

  const teaser = extractTeaserFromBody(body, asked.reply.excerpt);
  if (!teaser) {
    return failedAttempt(EXCERPT_NOT_IN_BODY_ISSUE);
  }

  const bridge = asked.reply.bridge.replace(/\s+/g, " ").trim();
  const content = assembleLifeTeaser(teaser, bridge, body);
  const gateInput = { content, promise: o.promise, narratorFirstPerson: o.narratorFirstPerson };

  return { content, issues: lifeTeaserIssues(gateInput) };
}

/** Lỗi C2 của THÂN: đổi teaser không sửa được nên chặn ngay, không tốn lượt AI. */
function bodyBlockedResult(body: string): AttachTeaserResult | null {
  const bodyIssues = bodyEventIssues(body);
  if (!bodyIssues.length) {
    return null;
  }

  const warning = `Teaser: ${bodyIssues.join(ISSUE_SEPARATOR)} (thân truyện, đổi teaser không sửa được)`;

  return { content: body, warning };
}

/** Content đã có teaser cũ còn đạt C1–C4 với thân hiện tại thì giữ nguyên, không tốn lượt AI. */
function keptTeaserResult(o: AttachTeaserInput, body: string): AttachTeaserResult | null {
  const issues = lifeTeaserIssues({ content: o.content, promise: o.promise, narratorFirstPerson: o.narratorFirstPerson });
  const hasValidTeaser = body !== o.content && !issues.length;

  return hasValidTeaser ? { content: o.content, warning: null } : null;
}

/**
 * Gắn teaser + câu nối vào đầu content (idempotent: bóc teaser cũ bằng marker; teaser cũ còn đạt C1–C4 với thân hiện tại thì giữ, không tốn lượt AI).
 * AI chọn đoạn trích và viết câu nối, máy cắt teaser nguyên văn từ thân rồi chấm C1–C4; trượt thì thử lại kèm lỗi, tối đa LIFE_TEASER_MAX_REWRITES lần.
 * Hết lượt vẫn trượt → trả nguyên THÂN (không để teaser dở lọt vào content) kèm `warning` để cổng mở đầu chặn. Chỉ ném khi hết quota.
 */
export async function attachLifeTeaser(o: AttachTeaserInput): Promise<AttachTeaserResult> {
  const { body } = splitLifeTeaser(o.content);
  const early = bodyBlockedResult(body) ?? keptTeaserResult(o, body);
  if (early) {
    return early;
  }

  let issues: string[] = [];
  for (let attempt = 0; attempt <= LIFE_TEASER_MAX_REWRITES; attempt++) {
    const outcome = await attemptTeaser(o, body, issues);
    if (!outcome.issues.length) {
      return { content: outcome.content, warning: null };
    }

    issues = outcome.issues;
  }

  const warning = `Teaser: ${issues.join(ISSUE_SEPARATOR)}`;

  return { content: body, warning };
}
