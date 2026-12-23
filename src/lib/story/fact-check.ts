// Soát sự thật kịch bản lịch sử: một lượt AI riêng (khác lượt viết) đối chiếu mọi khẳng định với hồ sơ tư liệu,
// trả các câu không được ủng hộ kèm câu sửa → vá chuỗi → soát lại. Kênh không hư cấu: còn lỗi thì không render.
import { z } from "zod";
import type { RoutedTextProvider } from "@/lib/ai/types";
import { StoryPromptKey } from "@/lib/prompts/enums/StoryPromptKey.enum";
import { promptList, promptText } from "@/lib/prompts/store";
import type { FactIssue } from "./history-types";

/** Ký tự đặc biệt của regex cần thoát khi dựng mẫu từ danh sách từ khoá. */
const REGEX_SPECIAL = /[.*+?^${}()|[\]\\]/g;

/** Số vòng vá tối đa (tổng số lượt soát = 1 + số vòng vá). */
export const FACT_FIX_ROUNDS = 2;
/** Chỗ cho câu trả lời của lượt soát; model tính cả phần suy nghĩ vào giới hạn này, 8k từng làm JSON bị cắt giữa chừng. */
const FACT_CHECK_MAX_OUTPUT_TOKENS = 32_000;

export const factIssuesSchema = z.object({
  issues: z.array(
    z.object({
      quote: z.string(),
      verdict: z.enum(["khong-co", "mau-thuan"]),
      note: z.string(),
      fix: z.string(),
    }),
  ),
});

/** Kịch bản còn lỗi sự thật sau mọi vòng sửa — đề tài chuyển "chờ sửa", không render. */
export class FactCheckFailedError extends Error {
  constructor(
    message: string,
    readonly issues: FactIssue[],
  ) {
    super(message);
  }
}

/** Prompt soát: chỉ trả các câu KHÔNG được hồ sơ ủng hộ hoặc mâu thuẫn, kèm câu sửa theo hồ sơ. */
export function factCheckPrompt(script: string, dossierText: string) {
  const dossier = dossierText;
  const systemText = promptText(StoryPromptKey.HistoryFactCheckSystem);
  const auditText = promptText(StoryPromptKey.HistoryFactCheckPrompt, { dossier, script });

  return { system: systemText, prompt: auditText };
}

/** Mẫu khớp tên nguồn tra cứu (không phân biệt hoa thường), dựng từ danh sách truyền vào; sử liệu gốc / sử gia thì được nêu. */
function referenceMentionPattern(words: readonly string[]): RegExp {
  const escaped = words.map((word) => word.replace(REGEX_SPECIAL, "\\$&"));
  const alternatives = escaped.join("|");

  return new RegExp(alternatives, "i");
}

/** Câu trong kịch bản nêu tên nguồn tra cứu — lớp kiểm bằng code sau lượt soát AI (AI có thể bỏ sót). */
export function referenceMentionIssues(script: string): FactIssue[] {
  const words = promptList(StoryPromptKey.HistoryReferenceMentions);

  return mentionIssues({ script, words });
}

/** Như `referenceMentionIssues` nhưng danh sách từ cấm do nơi gọi đưa; danh sách rỗng thì không cấm gì. */
export function mentionIssues({ script, words }: { script: string; words: readonly string[] }): FactIssue[] {
  if (words.length === 0) {
    return [];
  }

  const pattern = referenceMentionPattern(words);
  const sentences = script.match(/[^.!?…\n]+[.!?…]*/g) ?? [];
  const trimmed = sentences.map((sentence) => sentence.trim());
  const mentions = trimmed.filter((sentence) => pattern.test(sentence));

  return mentions.map((quote) => ({ quote, verdict: "khong-co" as const, note: "Lời kể nêu tên nguồn tra cứu (Wikipedia/hồ sơ/trang web) — kể thẳng sự kiện.", fix: "" }));
}

/** Thay lần xuất hiện đầu của mỗi `quote` bằng `fix` (rỗng = xoá); quote không có trong kịch bản thì bỏ qua. */
export function applyFactFixes(script: string, issues: FactIssue[]): string {
  let patched = script;
  for (const { quote, fix } of issues) {
    if (!quote || !patched.includes(quote)) continue;
    patched = patched.replace(quote, fix);
  }
  return patched.replace(/ {2,}/g, " ").replace(/ +([.,;:!?])/g, "$1");
}

/** Soát → vá → soát lại (tối đa FACT_FIX_ROUNDS vòng vá). Trả kịch bản cuối + lỗi còn lại (rỗng = đạt). */
export function factCheckScript(ai: RoutedTextProvider, script: string, dossierText: string): Promise<{ script: string; issues: FactIssue[] }> {
  return auditScriptFacts({ ai, script, dossierText });
}

/** Một lượt soát kèm tuỳ chọn của kênh; bỏ trống mọi tuỳ chọn là hành vi của lịch sử. */
export interface FactCheckRequest {
  /** Bộ định tuyến AI. */
  ai: RoutedTextProvider;
  /** Kịch bản cần soát. */
  script: string;
  /** Hồ sơ đối chiếu. */
  dossierText: string;
  /** Prompt soát riêng của kênh. */
  prompt?: (input: { script: string; dossierText: string }) => { system: string; prompt: string };
  /** Cụm từ lời kể không được nói ra. */
  mentions?: readonly string[];
  /** Có mặt thì mọi bản vá phải được soát lại, hết lượt còn lỗi thì trả lỗi mà không vá. */
  recheck?: {
    /** Lỗi do code tìm thấy, gộp với lỗi của AI mỗi lượt. */
    codeIssues?: (script: string) => FactIssue[];
    /** Cách vá của nơi gọi (vd giữ ranh giới đoạn). */
    patch?: (input: { script: string; issues: FactIssue[] }) => string;
  };
  /** Gọi trước mỗi lượt AI; ném lỗi để dừng. */
  beforeCall?: () => Promise<void>;
  /** Huỷ lượt AI đang chạy. */
  signal?: AbortSignal;
}

async function findFactIssues(request: FactCheckRequest): Promise<FactIssue[]> {
  const { ai, script, dossierText, prompt, signal, beforeCall } = request;
  await beforeCall?.();
  const auditPrompt = prompt ? prompt({ script, dossierText }) : factCheckPrompt(script, dossierText);
  const cancellation = signal ? { signal } : {};
  const { issues } = await ai.generateJson({
    ...auditPrompt,
    ...cancellation,
    schema: factIssuesSchema,
    temperature: 0,
    job: "fact-check",
    maxOutputTokens: FACT_CHECK_MAX_OUTPUT_TOKENS,
  });

  return issues;
}

function spokenMentions({ script, mentions }: { script: string; mentions: readonly string[] | undefined }): FactIssue[] {
  return mentions ? mentionIssues({ script, words: mentions }) : referenceMentionIssues(script);
}

async function auditUntilClean(request: FactCheckRequest): Promise<{ script: string; issues: FactIssue[] }> {
  const { mentions, recheck = {} } = request;
  const patch = recheck.patch ?? (({ script, issues }) => applyFactFixes(script, issues));
  let current = request.script;
  for (let round = 0; ; round++) {
    const found = await findFactIssues({ ...request, script: current });
    const coded = recheck.codeIssues?.(current) ?? [];
    const banned = spokenMentions({ script: current, mentions });
    const issues = [...found, ...coded, ...banned];
    const exhausted = !issues.length || round >= FACT_FIX_ROUNDS;
    const patched = exhausted ? current : patch({ script: current, issues });
    if (patched === current) {
      return { script: current, issues };
    }

    current = patched;
  }
}

/**
 * Soát sự thật với prompt, danh sách cấm và cách vá do nơi gọi đưa.
 *
 * @remarks Không có `recheck` (lịch sử): vòng cuối, lỗi nào tìm thấy đúng câu trong kịch bản thì áp luôn câu sửa của chính lượt soát
 * (rỗng = xoá câu) vì câu sửa bám hồ sơ; chỉ lỗi KHÔNG định vị được mới giữ lại (28/11/2026: kịch bản Quang Trung 6.080 từ bị gác
 * vì 3 câu sai nhỏ dù đã có sẵn câu sửa). Câu nêu tên nguồn mà AI bỏ sót vẫn thành lỗi để đề tài "chờ sửa", không render.
 */
export async function auditScriptFacts(request: FactCheckRequest): Promise<{ script: string; issues: FactIssue[] }> {
  if (request.recheck) {
    return auditUntilClean(request);
  }

  const { mentions } = request;
  let current = request.script;
  for (let round = 0; ; round++) {
    const issues = await findFactIssues({ ...request, script: current });
    if (!issues.length || round >= FACT_FIX_ROUNDS) {
      const located = issues.filter((i) => i.quote && current.includes(i.quote));
      current = applyFactFixes(current, located);
      const unresolved = issues.filter((i) => !located.includes(i));
      const spoken = spokenMentions({ script: current, mentions });
      const leftover = spoken.filter((m) => !unresolved.some((i) => i.quote.includes(m.quote) || m.quote.includes(i.quote)));
      return { script: current, issues: [...unresolved, ...leftover] };
    }
    current = applyFactFixes(current, issues);
  }
}
