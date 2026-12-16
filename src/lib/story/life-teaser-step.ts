import { z } from "zod";
import type { RoutedJsonRequest } from "@/lib/ai/types";
import { QuotaExhaustedError } from "@/lib/ai/gemini";
import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { promptList, promptText } from "@/lib/prompts/store";
import { openingDictionIssues } from "./life-opening-diction";
import { audibleBodyOpening } from "./life-opening-style";
import { OpeningStyle } from "./enums/OpeningStyle.enum";
import { isRivalOpeningStyle } from "./life-rival-opening";
import type { Ai, Prompt } from "./editor";
import { preservesReadAloudFacts, readAloudBodyOpening } from "./life-read-aloud";
import type { LifePromise } from "./life-promise";
import {
  assembleLifeTeaser,
  bodyEventIssues,
  type LifeTeaserParts,
  hasSourceNumbers,
  LIFE_TRAILER_MAX_CHARS,
  LIFE_TRAILER_MIN_CHARS,
  LIFE_SECOND_EVENT_CHARS,
  lifeTeaserIssues,
  splitLifeTeaser,
} from "./life-teaser";

/** Số lượt viết lại tối đa sau lượt đầu — bằng MAX_REWRITES của biên tập viên mở đầu (editor.ts). */
export const LIFE_TEASER_MAX_REWRITES = 2;

/** Thân truyện dài hơn ngần này ký tự thì chỉ gửi AI phần cuối (nửa sau, nơi cao trào). */
export const LIFE_TEASER_PROMPT_MAX_CHARS = 120000;

/** Số ký tự đầu thân đưa vào prompt để câu nối dẫn đúng vào câu đầu truyện. */
const OPENING_PREVIEW_CHARS = LIFE_SECOND_EVENT_CHARS;

/** Dấu ngăn các lỗi trong lý do chặn cổng. */
const ISSUE_SEPARATOR = " | ";

/** Nhiệt độ lượt viết lời dẫn từ dữ kiện của thân truyện. */
export const LIFE_TRAILER_TEMPERATURE = 0.4;

/** Trailer là lời dẫn mới nên dùng cùng chuỗi nhà cung cấp với Writer. */
const TRAILER_WRITER_JOB = "writer";

/** Lời dẫn, tên dùng để đối chiếu với thân và câu chuyển sang giọng kể radio. */
export function lifeTeaserSchema() {
  const range = { min: String(LIFE_TRAILER_MIN_CHARS), max: String(LIFE_TRAILER_MAX_CHARS) };

  return z.object({
    openingStyle: z.enum(OpeningStyle).default(OpeningStyle.TRAILER),
    protagonist: z.string().trim().min(1).describe(promptText(LifePromptKey.TrailerSchemaProtagonist)),
    trailer: z.string().min(1).describe(promptText(LifePromptKey.TeaserSchemaExcerpt, range)),
    bridge: z.string().describe(promptText(LifePromptKey.TeaserSchemaBridge)),
  });
}

/** Đầu vào bước gắn teaser. */
export type AttachTeaserInput = {
  /** Content hiện có; nếu đã có teaser cũ thì bị bóc trước khi gắn mới. */
  content: string;
  /** Lời hứa khoá của truyện. */
  promise: LifePromise;
  /** Ngôi kể: true = "tôi", false = ngôi thứ ba, null = chưa rõ. */
  narratorFirstPerson: boolean | null;
  /** Tên hiển thị của kênh phát truyện. */
  channelName: string;
  /** Kiểu đã lưu cùng bản thảo khi chấm lại một chương. */
  openingStyle?: OpeningStyle | null;
  /** Kiểu bắt buộc khi dựng bản so sánh cùng định dạng. */
  requiredOpeningStyle?: OpeningStyle;
  /** Nhiệt độ thử nghiệm; production dùng mặc định của trailer. */
  temperature?: number;
  /** AI viết trailer và câu chuyển. */
  ai: Ai;
};

/** Kết quả gắn teaser: `content` có teaser khi đạt, là nguyên thân khi trượt; `warning` khác null khi trượt hết lượt. */
export type AttachTeaserResult = {
  /** Content sau bước teaser. */
  content: string;
  /** Kiểu của phần mở đã qua cổng. */
  openingStyle?: OpeningStyle;
  /** Lý do trượt (tiêu chí + số) để cổng mở đầu chặn; null khi đạt. */
  warning: string | null;
};

/** Một lượt thử: content đã ghép và các lỗi máy còn lại. */
type TeaserAttempt = {
  /** Content ghép của lượt này; rỗng khi AI thất bại. */
  content: string;
  /** Kiểu do Writer chọn, có khi nhận được nội dung. */
  openingStyle?: OpeningStyle;
  /** Lỗi nằm trong phần thân nguyên vẹn của MID_SCENE/CLOCK. */
  requiresBodyRewrite?: boolean;
  /** Lỗi cổng máy; rỗng = đạt. */
  issues: string[];
};


/** Câu dặn ngôi kể cho câu nối. */
function narratorInstruction(narratorFirstPerson: boolean | null): string {
  if (narratorFirstPerson === null) {
    return promptText(LifePromptKey.TeaserStepNarratorUnknown);
  }

  const key = narratorFirstPerson ? LifePromptKey.TeaserStepNarratorFirst : LifePromptKey.TeaserStepNarratorThird;

  return promptText(key);
}

/** Phần thân gửi AI: cả thân nếu vừa giới hạn, nếu quá dài thì dùng đoạn cuối cùng phần mở đầu gửi riêng. */
function promptBody(body: string): string {
  if (body.length <= LIFE_TEASER_PROMPT_MAX_CHARS) {
    return body;
  }

  const tail = body.slice(-LIFE_TEASER_PROMPT_MAX_CHARS);

  return tail.trimStart();
}

/** Phần lỗi lượt trước đưa vào prompt thử lại. */
function previousIssuesBlock(issues: readonly string[]): string {
  if (!issues.length) {
    return "";
  }

  const lines = issues.map((issue) => `- ${issue}`).join("\n");

  return promptText(LifePromptKey.TeaserStepPreviousIssues, { lines });
}

/** Ngữ cảnh nguồn cho một lượt Writer viết phần mở. */
type OpeningPromptInput = Pick<AttachTeaserInput, "promise" | "narratorFirstPerson" | "channelName"> & {
  /** Thân đã qua biên tập dùng để kiểm dữ kiện. */
  body: string;
  /** Phản hồi khi viết lại lượt trước. */
  issues?: readonly string[];
};

/** Lời hứa đã khóa, thân nguồn và phản hồi của lượt kiểm trước dành cho người viết phần mở. */
export function lifeTeaserPrompt({ body, promise, narratorFirstPerson, channelName, issues = [] }: OpeningPromptInput): Prompt {
  const preview = body.slice(0, OPENING_PREVIEW_CHARS);
  const system = promptText(LifePromptKey.TeaserStepSystem);
  const channel = promptText(LifePromptKey.TeaserStepChannel, { channelTitle: channelName });
  const promptVars = {
    title: promise.title,
    scene: promise.scene,
    roles: promise.roles.join(", ") || "(không rõ)",
    body: promptBody(body),
    min: String(LIFE_TRAILER_MIN_CHARS),
    max: String(LIFE_TRAILER_MAX_CHARS),
    examples: promptList(LifePromptKey.TrailerVoiceSamples).join("\n\n"),
    preview,
    narrator: narratorInstruction(narratorFirstPerson),
    previousIssues: previousIssuesBlock(issues),
  };
  const instructions = promptText(LifePromptKey.TeaserStepPrompt, promptVars);
  const prompt = channel + "\n" + instructions;

  return { system, prompt };
}

/** Lượt thử thất bại với một lỗi, chưa có content ghép. */
function failedAttempt(issue: string): TeaserAttempt {
  return { content: "", issues: [issue] };
}

export { readAloudBodyOpening } from "./life-read-aloud";

/** Kết quả đọc lại chỉ thay những phần được đưa cho người kể. */
const readAloudSchema = z.object({
  trailer: z.string().trim().min(1),
  bridge: z.string().trim().min(1),
  bodyOpening: z.string().trim().min(1),
});

/** Dữ liệu giữ nguyên qua mỗi lần Writer viết lại phần mở. */
type OpeningAttemptInput = {
  /** Dữ kiện, kênh và route của bản dựng. */
  input: AttachTeaserInput;
  /** Thân nguyên bản dùng để đối chiếu dữ kiện. */
  body: string;
  /** Đoạn đã xác nhận có ranh giới để viết lại. */
  original: string;
  /** Lỗi bản ghép ở lượt trước. */
  issues: readonly string[];
};

/** Lượt đọc thành tiếng nhận thêm bản dẫn nháp của chính lần thử này. */
type ReadAloudInput = OpeningAttemptInput & {
  /** Bản dẫn nháp do Writer vừa viết. */
  draft: z.infer<ReturnType<typeof lifeTeaserSchema>>;
};

/** Cả hai lượt đi qua cùng chuỗi Writer và dùng cùng nhiệt độ trong một lần dựng. */
function writerOptions(input: AttachTeaserInput) {
  const temperature = input.temperature ?? LIFE_TRAILER_TEMPERATURE;

  return { temperature, tier: "quality", job: TRAILER_WRITER_JOB } as const;
}

/** Dữ liệu cho lượt đọc lại chỉ gồm bản dẫn, đoạn được giao và cảnh kế tiếp để nối. */
function readAloudPrompt({ input, draft, body, original, issues }: ReadAloudInput): Prompt {
  const suffix = body.slice(original.length);
  const script = JSON.stringify({ trailer: draft.trailer, bridge: draft.bridge, bodyOpening: original });
  const promptVars = {
    examples: promptList(LifePromptKey.TrailerVoiceSamples).join("\n\n"),
    script, preview: suffix.trimStart().slice(0, OPENING_PREVIEW_CHARS), title: input.promise.title,
    scene: input.promise.scene, channelTitle: input.channelName, previousIssues: previousIssuesBlock(issues),
    min: String(LIFE_TRAILER_MIN_CHARS), max: String(LIFE_TRAILER_MAX_CHARS),
  };
  const prompt = promptText(LifePromptKey.TeaserReadAloud, promptVars);
  const system = promptText(LifePromptKey.TeaserStepSystem);

  return { system, prompt };
}

/** Ghép bản đã đọc lại với đúng đuôi chương lấy từ nguồn, rồi kiểm bản người nghe sẽ nghe. */
async function readAloudTrailer(source: ReadAloudInput): Promise<TeaserAttempt> {
  const { input, draft, body, original } = source;
  const request = readAloudPrompt(source);
  const reading = await askWriter(input.ai, { ...writerOptions(input), ...request, schema: readAloudSchema });
  if ("issue" in reading) {
    return failedAttempt(reading.issue);
  }

  const revised = reading.reply;
  const suffix = body.slice(original.length);
  const bodyOpening = revised.bodyOpening.trim();
  if (!hasSourceNumbers({ text: bodyOpening, source: original })) {
    const issue = promptText(LifePromptKey.TrailerIssueNumbers);

    return failedAttempt(issue);
  }

  const trailer = revised.trailer.replace(/\s+/g, " ").trim();
  if (!preservesReadAloudFacts({ original, revised: bodyOpening, trailer })) {
    const issue = promptText(LifePromptKey.ReadAloudIssueFacts);

    return failedAttempt(issue);
  }

  const bridge = revised.bridge.replace(/\s+/g, " ").trim();
  const content = assembleLifeTeaser(trailer, bridge, bodyOpening + suffix);
  const openingStyle = OpeningStyle.TRAILER;
  const gateIssues = lifeTeaserIssues({ content, sourceBody: body, openingStyle, protagonist: draft.protagonist, promise: input.promise, channelName: input.channelName });

  return { content, openingStyle, issues: gateIssues };
}

/** Mỗi lượt bắt đầu từ thân nguồn, không sử dụng bản chỉnh trượt cổng làm bằng chứng. */
async function attemptTeaser({ input: o, body, original, issues }: OpeningAttemptInput): Promise<TeaserAttempt> {
  const { promise, narratorFirstPerson, channelName } = o;
  const request = lifeTeaserPrompt({ body, promise, narratorFirstPerson, channelName, issues });
  const styleInstruction = o.requiredOpeningStyle ? promptText(LifePromptKey.TrailerStyleRequest, { label: o.requiredOpeningStyle }) : "";
  const prompt = [request.prompt, styleInstruction].filter(Boolean).join("\n");

  const writing = await askWriter(o.ai, { ...request, ...writerOptions(o), prompt, schema: lifeTeaserSchema() });
  if ("issue" in writing) {
    return failedAttempt(writing.issue);
  }

  const draft = writing.reply;
  const openingStyle = draft.openingStyle;
  if (o.requiredOpeningStyle && openingStyle !== o.requiredOpeningStyle) {
    return failedAttempt(styleInstruction);
  }
  if (openingStyle === OpeningStyle.TRAILER) {
    return readAloudTrailer({ input: o, draft, body, original, issues });
  }

  return directOpeningAttempt({ input: o, draft, body });
}

/** Kiểu mở trong cảnh không sửa thân; nếu thân còn sáo thì lượt sau phải xử lý cả cảnh. */
function directOpeningAttempt({ input, draft, body }: Pick<ReadAloudInput, "input" | "draft" | "body">): TeaserAttempt {
  const { promise, channelName } = input;
  const openingStyle = draft.openingStyle;
  const trailer = draft.trailer.replace(/\s+/g, " ").trim();
  const bridge = draft.bridge.replace(/\s+/g, " ").trim();
  const audibleBody = audibleBodyOpening({ first: trailer, second: bridge, rest: body });
  const bodyDiction = openingDictionIssues(audibleBody);
  if (bodyDiction.length) {
    return { content: body, openingStyle, requiresBodyRewrite: true, issues: bodyDiction };
  }

  const content = assembleLifeTeaser(trailer, bridge, body);
  const openingIssues = lifeTeaserIssues({ content, openingStyle, protagonist: draft.protagonist, promise, channelName });

  return { content, openingStyle, issues: openingIssues };
}

/** Chỉ lỗi của provider được tính vào ngân sách thử lại; lỗi kho prompt hay cổng máy phải nổi lên service. */
async function askWriter<T>(ai: Ai, request: RoutedJsonRequest<T>): Promise<{ reply: T } | { issue: string }> {
  try {
    const reply = await ai.generateJson(request);

    return { reply };
  } catch (error) {
    if (error instanceof QuotaExhaustedError) {
      throw error;
    }

    const detail = error instanceof Error ? error.message.slice(0, 160) : String(error);
    const issue = `AI lỗi khi viết phần mở (${detail})`;

    console.warn("⚠ Bước teaser: AI lỗi:", detail);

    return { issue };
  }
}

/** Lỗi C2 của THÂN: đổi teaser không sửa được nên chặn ngay, không tốn lượt AI. */
function bodyBlockedResult(body: string): AttachTeaserResult | null {
  const bodyIssues = bodyEventIssues(body);
  if (!bodyIssues.length) {
    return null;
  }

  const issues = bodyIssues.join(ISSUE_SEPARATOR);
  const warning = promptText(LifePromptKey.TeaserStepBodyBlocked, { issues });

  return { content: body, warning };
}

/** Content đã có trailer còn đạt yêu cầu với thân hiện tại thì giữ nguyên, không tốn lượt AI. */
function keptTeaserResult(o: AttachTeaserInput, parts: LifeTeaserParts): AttachTeaserResult | null {
  const openingStyle = o.openingStyle;
  const requiresNewStyle = o.requiredOpeningStyle && openingStyle !== o.requiredOpeningStyle;
  const needsWriter = !parts.teaser || !openingStyle || requiresNewStyle;
  if (needsWriter) {
    return null;
  }

  const issues = lifeTeaserIssues({ content: o.content, promise: o.promise, channelName: o.channelName, openingStyle });
  if (issues.length) {
    return null;
  }

  return { content: o.content, warning: null, openingStyle };
}

/** Kiểu mở của đối thủ được giao hoặc đã lưu; null khi chương theo trailer/giữa cảnh/đồng hồ. */
function rivalStyleOf(o: AttachTeaserInput): OpeningStyle | null {
  const style = o.requiredOpeningStyle ?? o.openingStyle;

  return style && isRivalOpeningStyle(style) ? style : null;
}

/** Kiểu mở của đối thủ nằm ngay trong thân do Writer viết: không gọi AI trailer, chỉ chấm cổng máy trên thân. */
function rivalOpeningResult(o: AttachTeaserInput, body: string, style: OpeningStyle): AttachTeaserResult {
  const issues = lifeTeaserIssues({ content: body, promise: o.promise, channelName: o.channelName, openingStyle: style });
  if (issues.length) {
    const warning = `Teaser: ${issues.join(ISSUE_SEPARATOR)}`;

    return { content: body, warning };
  }

  return { content: body, openingStyle: style, warning: null };
}

/** Viết trailer từ thân đã biên tập. Hết lượt thì trả thân và lý do để cổng chặn bản dựng. Kiểu mở của đối thủ thì giữ thân và chỉ chấm. */
export async function attachLifeTeaser(o: AttachTeaserInput): Promise<AttachTeaserResult> {
  const parts = splitLifeTeaser(o.content);
  const body = parts.body;
  const blocked = bodyBlockedResult(body);
  if (blocked) {
    return blocked;
  }

  const rivalStyle = rivalStyleOf(o);
  if (rivalStyle) {
    return rivalOpeningResult(o, body, rivalStyle);
  }

  const early = keptTeaserResult(o, parts);
  if (early) {
    return early;
  }

  const needsReadAloud = !o.requiredOpeningStyle || o.requiredOpeningStyle === OpeningStyle.TRAILER;
  const original = readAloudBodyOpening(body);
  if (needsReadAloud && !original) {
    const warning = promptText(LifePromptKey.ReadAloudIssueBoundary);

    return { content: body, warning };
  }

  let writerInput = o;
  let issues: string[] = [];
  for (let attempt = 0; attempt <= LIFE_TEASER_MAX_REWRITES; attempt++) {
    const outcome = await attemptTeaser({ input: writerInput, body, original, issues });
    if (!outcome.issues.length) {
      return { content: outcome.content, openingStyle: outcome.openingStyle, warning: null };
    }

    issues = outcome.issues;
    if (outcome.requiresBodyRewrite && o.requiredOpeningStyle) {
      break;
    }

    writerInput = outcome.requiresBodyRewrite ? { ...o, requiredOpeningStyle: OpeningStyle.TRAILER } : writerInput;
  }

  const warning = `Teaser: ${issues.join(ISSUE_SEPARATOR)}`;

  return { content: body, warning };
}
