// Biên tập viên AI: chấm 300 từ đầu chương theo OPENING_RULES ngay sau lượt viết đầu (trước các lượt "viết tiếp" và trước khi
// đọc giọng) — không đạt thì viết lại riêng phần mở đầu, tối đa MAX_REWRITES lần. Không bao giờ chặn pipeline: lỗi chấm thì giữ bản gốc.
import { z } from "zod";
import { QuotaExhaustedError } from "@/lib/ai/gemini";
import type { JsonRequest, TextRequest } from "@/lib/ai/types";
import { OPENING_RULES, wordCount } from "./prompts";

export const OPENING_WORDS = 300;
const MAX_REWRITES = 2;

type Prompt = { system: string; prompt: string };

/** Kiểm tra máy (không gọi AI) trên đoạn mở đầu: trả danh sách lỗi, rỗng = đạt. Ví dụ: câu cấm, trùng mở đầu truyện trước. */
export type OpeningLint = (opening: string) => string[];

/**
 * Bộ luật chấm mở đầu theo thể loại: luật đánh số + vai biên tập viên.
 * `openingWords` = số từ đầu bị chấm (mặc định OPENING_WORDS); `lint` = kiểm tra máy chạy cùng lượt chấm của AI (không đạt = viết lại).
 */
/** `title`: tiêu đề video — có thì biên tập viên chấm cả luật "mở đầu diễn đúng cảnh tiêu đề hứa". */
export type OpeningCheck = { rules: readonly string[]; editor: string; openingWords?: number; lint?: OpeningLint; title?: string };

/** Lỗi cần sửa của đoạn mở đầu: số thứ tự luật AI chấm trượt + lỗi kiểm tra máy. */
export type OpeningFailures = { rules: number[]; lint: readonly string[] };

/** Mặc định: kênh tu tiên (OPENING_RULES). Chuyện đời dùng LIFE_OPENING_CHECK, lịch sử HISTORY_OPENING_CHECK. */
export const XIANXIA_OPENING_CHECK: OpeningCheck = {
  rules: OPENING_RULES,
  editor: "Bạn là biên tập viên khó tính của kênh truyện audio tu tiên trên YouTube. Bạn chấm xem đoạn mở đầu có giữ được người nghe trong 20 giây đầu không.",
};
export type Ai = { generateText(req: TextRequest): Promise<string>; generateJson<T>(req: JsonRequest<T>): Promise<T> };

/** Đoạn văn: ngăn bằng dòng trống; chương AI viết chỉ xuống dòng đơn thì tính mỗi dòng là một đoạn. */
const paragraphs = (content: string) => {
  const byBlank = content.split(/\n{2,}/);
  return byBlank.length > 1 ? byBlank : content.split(/\n/);
};

/** Gom các đoạn đầu tới khi đủ `words` từ; phần còn lại là thân chương (có thể rỗng). */
export function splitOpening(content: string, words = OPENING_WORDS) {
  const paras = paragraphs(content);
  let n = 0;
  let i = 0;
  while (i < paras.length && n < words) n += wordCount(paras[i++]);
  return { opening: paras.slice(0, i).join("\n\n").trim(), rest: paras.slice(i).join("\n\n").trim() };
}

/** "Mở đầu" dài quá mức này = không cắt được đoạn (cả chương một khối) → không viết lại, tránh thay cả chương bằng bản ngắn. */
const maxRewriteWords = (check: OpeningCheck) => (check.openingWords ?? OPENING_WORDS) * 2;

export const reviewSchema = z.object({
  pass: z.boolean().describe("true nếu đạt TẤT CẢ luật"),
  failed: z.array(z.number().int()).describe("Số thứ tự (0-based) các luật KHÔNG đạt"),
  note: z.string().describe("1 câu: lỗi nặng nhất"),
});

export function reviewPrompt(opening: string, check: OpeningCheck = XIANXIA_OPENING_CHECK): Prompt {
  return {
    system: check.editor,
    prompt: `Chấm đoạn mở đầu chương dưới đây theo từng luật (đánh số từ 0). Chỉ đạt khi đúng TẤT CẢ.\n\n${check.rules.map((r, i) => `${i}. ${r}`).join("\n")}${check.title ? `\n\n# Tiêu đề video (người xem bấm vào vì câu này)\n${check.title}` : ""}\n\n# Đoạn mở đầu\n${opening}`,
  };
}

/**
 * Prompt viết lại CHỈ đoạn mở đầu, nêu đúng các luật trượt. `failed` là mảng số thứ tự luật (như trước) hoặc OpeningFailures khi có cả lỗi kiểm tra máy.
 */
export function rewriteOpeningPrompt(base: Prompt, opening: string, failed: number[] | OpeningFailures, check: OpeningCheck = XIANXIA_OPENING_CHECK): Prompt {
  const { rules: failedRules, lint } = Array.isArray(failed) ? { rules: failed, lint: [] } : failed;
  const rules = [...failedRules.filter((i) => check.rules[i]).map((i) => `- ${check.rules[i]}`), ...lint.map((x) => `- ${x}`)];
  return {
    system: base.system,
    prompt: `${base.prompt}\n\n# Đoạn mở đầu đã viết\n${opening}\n\nĐoạn mở đầu trên CHƯA đạt các luật sau:\n${rules.join("\n")}\n\nViết lại CHỈ đoạn mở đầu này: giữ nguyên diễn biến, nhân vật và chỗ dừng để nối tiếp được phần sau, độ dài tương đương (~${wordCount(opening)} từ), sửa đúng các lỗi trên. Chỉ trả về đoạn mở đầu mới, không viết tiếp, không lời bình.`,
  };
}

/** Ghép mở đầu mới với thân chương; AI lỡ chép luôn thân thì cắt phần chép đó đi. */
export function replaceOpening(content: string, newOpening: string, words = OPENING_WORDS) {
  const { rest } = splitOpening(content, words);
  let head = newOpening.trim();
  const firstRest = rest.split(/\n{2,}/)[0]?.trim();
  if (firstRest) {
    const at = head.indexOf(firstRest);
    if (at >= 0) head = head.slice(0, at).trim();
  }
  return rest ? `${head}\n\n${rest}` : head;
}

async function review(ai: Ai, opening: string, check: OpeningCheck) {
  return ai.generateJson({ ...reviewPrompt(opening, check), schema: reviewSchema, temperature: 0.2, tier: "cheap", task: "summary" });
}

/**
 * Chấm đoạn mở đầu (AI theo `check.rules` + kiểm tra máy `check.lint`) và viết lại tối đa MAX_REWRITES lần tới khi đạt.
 * Không bao giờ ném lỗi trừ hết quota: lỗi chấm → giữ bản hiện có; vẫn trượt → trả bản ít lỗi nhất kèm `warning`.
 */
export async function polishOpening(content: string, base: Prompt, ai: Ai, check: OpeningCheck = XIANXIA_OPENING_CHECK): Promise<{ content: string; warning: string | null }> {
  if (!content.trim()) return { content, warning: null };
  const words = check.openingWords ?? OPENING_WORDS;
  let best = { content, failed: Number.POSITIVE_INFINITY, rules: [] as number[], lint: [] as string[] };
  let current = content;
  try {
    for (let round = 0; ; round++) {
      const opening = splitOpening(current, words).opening;
      const issues = check.lint?.(opening) ?? [];
      const r = await review(ai, opening, check);
      if (r.pass && !issues.length) return { content: current, warning: null };
      const failed = r.failed.length + issues.length;
      if (failed < best.failed) best = { content: current, failed, rules: r.failed, lint: issues };
      if (round === MAX_REWRITES || wordCount(opening) > maxRewriteWords(check)) break;
      const fresh = await ai.generateText({ ...rewriteOpeningPrompt(base, opening, { rules: r.failed, lint: issues }, check), maxOutputTokens: 4000, temperature: 0.8, task: "story" });
      current = replaceOpening(current, fresh, words);
    }
  } catch (e) {
    if (e instanceof QuotaExhaustedError) throw e;
    console.warn("⚠ Biên tập viên AI lỗi — giữ bản hiện có:", e instanceof Error ? e.message.slice(0, 200) : e);
    return { content: Number.isFinite(best.failed) ? best.content : current, warning: null };
  }
  const broken = [...best.rules.map((i) => check.rules[i]?.split(/[—;(]/)[0].trim()), ...best.lint].filter(Boolean);
  return { content: best.content, warning: `Mở đầu chưa đạt (biên tập viên AI): ${broken.join(" | ")}` };
}

/**
 * Trang web (Vercel) mỗi lượt chỉ 300 giây — đã tốn 1 lượt viết 16k token, thêm tới 5 lượt chấm/viết lại dễ bị cắt giữa chừng.
 * Chỉ chấm khi chạy ngoài Vercel (daily trên GitHub Actions, máy local).
 */
export function shouldPolishOpening(env: Record<string, string | undefined> = process.env) {
  return !env.VERCEL;
}
