// Biên tập viên AI: chấm 300 từ đầu chương theo OPENING_RULES ngay sau lượt viết đầu (trước các lượt "viết tiếp" và trước khi
// đọc giọng) — không đạt thì viết lại riêng phần mở đầu, tối đa MAX_REWRITES lần. Không bao giờ ném lỗi (trừ hết quota): lỗi
// chấm thì giữ bản gốc NHƯNG luôn trả `warning` khác null (LIFE-OPENING-GATE AC-2) — nơi gọi (`service.ts`) coi mọi `warning`
// là CHƯA ĐẠT và áp cổng (`openingGateVerdict`), không tự dựng; không còn im lặng cho qua như trước.
import { z } from "zod";
import { QuotaExhaustedError } from "@/lib/ai/gemini";
import type { JsonRequest, TextRequest } from "@/lib/ai/types";
import type { Route } from "@/lib/ai/routing";
import type { ChannelId } from "@/lib/crew/channel-style";
import type { OpeningGateState } from "@/db/schema";
import { factCheckScript } from "./fact-check";
import { LIFE_STYLE_MASTER } from "./life-direction";
import { splitParagraphs } from "./paragraphs";
import { OPENING_RULES, wordCount } from "./prompts";

export const OPENING_WORDS = 300;
const MAX_REWRITES = 2;

export type Prompt = { system: string; prompt: string };

/** Kiểm tra máy (không gọi AI) trên đoạn mở đầu: trả danh sách lỗi, rỗng = đạt. Ví dụ: câu cấm, trùng mở đầu truyện trước. */
export type OpeningLint = (opening: string) => string[];

/**
 * Bộ luật chấm mở đầu theo thể loại: luật đánh số + vai biên tập viên.
 * `openingWords` = số từ đầu bị chấm (mặc định OPENING_WORDS); `lint` = kiểm tra máy chạy cùng lượt chấm của AI (không đạt = viết lại).
 */
/** `title`: tiêu đề video — có thì biên tập viên chấm cả luật "mở đầu diễn đúng cảnh tiêu đề hứa". */
export type OpeningCheck = { rules: readonly string[]; editor: string; openingWords?: number; revisionStyle?: string; lint?: OpeningLint; title?: string };

/** Lỗi cần sửa của đoạn mở đầu: số thứ tự luật AI chấm trượt + lỗi kiểm tra máy. */
export type OpeningFailures = { rules: number[]; lint: readonly string[] };

/** Mặc định: kênh tu tiên (OPENING_RULES). Chuyện đời dùng LIFE_OPENING_CHECK, lịch sử HISTORY_OPENING_CHECK. */
export const XIANXIA_OPENING_CHECK: OpeningCheck = {
  rules: OPENING_RULES,
  editor: "Bạn là biên tập viên khó tính của kênh truyện audio tu tiên trên YouTube. Bạn chấm xem đoạn mở đầu có giữ được người nghe trong 20 giây đầu không.",
};
export type Ai = {
  readonly lastModel?: string;
  generateText(req: TextRequest): Promise<string>;
  generateJson<T>(req: JsonRequest<T>): Promise<T>;
};

/** Gom các đoạn đầu tới khi đủ `words` từ; phần còn lại là thân chương (có thể rỗng). */
export function splitOpening(content: string, words = OPENING_WORDS) {
  const paras = splitParagraphs(content);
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
    system: check.revisionStyle ? `${base.system}\nChuẩn văn phong khi sửa đoạn:\n${check.revisionStyle}` : base.system,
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
    // AC-2: lỗi AI (không phải hết quota) KHÔNG được coi là đạt — trả warning rõ để nơi gọi áp cổng, không bao giờ im lặng cho qua.
    const detail = e instanceof Error ? e.message.slice(0, 160) : String(e);
    return { content: Number.isFinite(best.failed) ? best.content : current, warning: `Biên tập viên AI lỗi — chưa chấm được mở đầu (${detail})` };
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

/** Đầu vào quyết định cổng mở đầu/kịch bản (LIFE-OPENING-GATE AC-1..AC-3): `warning` là kết quả một lượt chấm
 * (`polishOpening`/`editScript`, null = đạt); `skipped` = lượt này không chấm được vì giới hạn 300s trên Vercel
 * (`shouldPolishOpening` tắt) — khác hẳn trượt luật. */
export type OpeningGateInput = { warning: string | null; skipped: boolean };

/**
 * Cổng mở đầu/kịch bản — quyết định THUẦN (không gọi AI/DB) chương có đủ điều kiện tự dựng không, theo kết quả
 * MỘT lượt chấm. Bỏ qua vì Vercel → "pending" (chưa chấm, không phải trượt — lượt daily kế tiếp phải chấm bù
 * trước khi dựng). Có chấm nhưng còn lỗi (luật trượt hết lượt sửa HOẶC biên tập viên AI lỗi, AC-2: không bao
 * giờ coi lỗi AI là đạt) → "blocked" (không tự dựng). Đạt → null (không chặn).
 */
export function openingGateVerdict(o: OpeningGateInput): OpeningGateState | null {
  if (o.skipped) return { status: "pending", reason: null };
  if (o.warning) return { status: "blocked", reason: o.warning };
  return null;
}

/**
 * Gộp cổng mở đầu và cổng Critic/kịch bản (2 lượt chấm độc lập) thành 1 trạng thái lưu trên chương: còn lượt
 * nào "blocked" thì chặn (ưu tiên lý do blocked); hết blocked mà còn lượt "pending" thì vẫn chưa đủ điều kiện
 * dựng; cả hai đạt mới null.
 */
export function combineOpeningGate(a: OpeningGateState | null, b: OpeningGateState | null): OpeningGateState | null {
  if (a?.status === "blocked") return a;
  if (b?.status === "blocked") return b;
  if (a?.status === "pending") return a;
  return b;
}

// --- Critic + Script Editor (spec §5.2): chấm & sửa CẢ kịch bản, khác lượt chấm mở đầu phía trên.
// Critic (Codex → Gemini, AI khác người viết) chấm theo đoạn; Script Editor chỉ viết lại ĐÚNG các đoạn Critic
// chỉ ra, giữ nguyên dữ kiện. Một lượt `editScript` chấm + sửa 1 lần; nơi gọi (`service.ts` runScriptCriticRound)
// lặp tối đa MAX_CRITIC_ROUNDS lượt cho tới khi đạt CRITIC_PASS_SCORE (LIFE-OPENING-GATE AC-4).

/** Loại góp ý Critic gắn vào một đoạn kịch bản. */
export const SCRIPT_ISSUE_KINDS = ["logic", "pacing", "emotion", "hook", "clarity"] as const;
export type ScriptIssueKind = (typeof SCRIPT_ISSUE_KINDS)[number];

/** Điểm tổng Critic chấm cả kịch bản, cùng thang 0–100 như QC AI (spec §8.2). */
const SCRIPT_SCORE_MAX = 100;

/** Ngưỡng điểm Critic chấp nhận (LIFE-OPENING-GATE AC-4) — dưới ngưỡng này, bản Script Editor vừa sửa phải được Critic chấm lại. */
export const CRITIC_PASS_SCORE = 75;
/** Số vòng Critic → Script Editor tối đa (AC-4) — còn dưới ngưỡng sau vòng cuối thì giữ lại (cổng "blocked"), không lặp vô hạn. */
export const MAX_CRITIC_ROUNDS = 2;

export const scriptIssueSchema = z.object({
  para: z.number().int().describe("Số thứ tự đoạn (0-based, theo cách chia đoạn bằng dòng trống) chứa lỗi"),
  kind: z.enum(SCRIPT_ISSUE_KINDS),
  note: z.string().describe("1 câu: lỗi gì"),
});
export type ScriptIssue = z.infer<typeof scriptIssueSchema>;

export const scriptCritiqueSchema = z.object({
  score: z.number().min(0).max(SCRIPT_SCORE_MAX).describe(`Điểm tổng kịch bản, 0-${SCRIPT_SCORE_MAX}`),
  issues: z.array(scriptIssueSchema),
});
export type ScriptCritique = z.infer<typeof scriptCritiqueSchema>;

/** Đầu vào Critic chấm cả kịch bản. `rules` do nơi gọi chọn theo thể loại (vd HISTORY_OPENING_RULES mở rộng). */
export type CritiqueScriptInput = { text: string; channel: ChannelId; rules: readonly string[]; routes: Route[] };

/** Prompt Critic: liệt kê luật + toàn bộ đoạn đã đánh số 0-based để AI trỏ đúng `para`. */
export function critiqueScriptPrompt(o: Pick<CritiqueScriptInput, "channel" | "rules">, paras: readonly string[]): Prompt {
  return {
    system: `Bạn là Critic khó tính của kênh "${o.channel}", đọc phê bình kịch bản khách quan, khác người viết. Chấm điểm 0-100 và chỉ góp ý theo đoạn, luôn nêu rõ số đoạn (para) và loại lỗi.`,
    prompt: `Chấm toàn bộ kịch bản theo các luật sau (đánh số từ 0):\n${o.rules.map((r, i) => `${i}. ${r}`).join("\n")}\n\nKịch bản (mỗi đoạn đã đánh số 0-based):\n${paras.map((p, i) => `[${i}] ${p}`).join("\n\n")}\n\nTrả score (điểm tổng) và issues: mỗi góp ý ghi đúng para đã đánh số, kind (logic|pacing|emotion|hook|clarity), note 1 câu lỗi nặng nhất của đoạn đó. Không góp ý chung chung, không góp ý đoạn ổn.`,
  };
}

/** Chỗ cho JSON trả về (score + mảng issues) — kịch bản dài vẫn chỉ chấm, không viết lại, nên nhỏ hơn nhiều lượt viết/soát. */
const CRITIC_MAX_OUTPUT_TOKENS = 4000;

/** Critic chấm cả kịch bản: điểm tổng + góp ý theo đoạn (rỗng = đạt, Script Editor không cần sửa gì). */
export async function critiqueScript(ai: Ai, o: CritiqueScriptInput): Promise<ScriptCritique> {
  const paras = splitParagraphs(o.text);
  return ai.generateJson({
    ...critiqueScriptPrompt(o, paras),
    schema: scriptCritiqueSchema,
    temperature: 0.2,
    tier: "quality",
    task: "story",
    role: "critic",
    routes: o.routes,
    maxOutputTokens: CRITIC_MAX_OUTPUT_TOKENS,
  });
}

/** Đầu vào Script Editor sửa cả kịch bản theo góp ý Critic. */
export type ReviseScriptInput = { text: string; issues: readonly ScriptIssue[]; channel: ChannelId; routes: Route[] };

const revisedParagraphSchema = z.object({ para: z.number().int(), text: z.string() });
export const reviseScriptSchema = z.object({ paragraphs: z.array(revisedParagraphSchema) });

/** Góp ý quy về đúng 1 đoạn trong kịch bản (bỏ góp ý Critic trỏ ra ngoài biên — AI bịa số đoạn). */
function issuesByParagraph(issues: readonly ScriptIssue[], paraCount: number): Map<number, ScriptIssue[]> {
  const byPara = new Map<number, ScriptIssue[]>();
  for (const issue of issues) {
    if (issue.para < 0 || issue.para >= paraCount) continue;
    byPara.set(issue.para, [...(byPara.get(issue.para) ?? []), issue]);
  }
  return byPara;
}

/** Prompt Script Editor: CHỈ đưa các đoạn bị Critic chỉ ra (không đoạn khác), kèm đúng góp ý của đoạn đó. */
export function reviseScriptPrompt(channel: ChannelId, flagged: readonly { para: number; text: string; issues: ScriptIssue[] }[]): Prompt {
  return {
    system: `Bạn là Script Editor của kênh "${channel}": chỉ viết lại ĐÚNG các đoạn Critic chỉ ra, giữ nguyên dữ kiện/diễn biến/độ dài tương đương, KHÔNG viết thêm/bớt đoạn, không đổi đoạn khác.`,
    prompt: `${channel === "chuyen-doi" ? `Chuẩn văn phong khi sửa đoạn:\n${LIFE_STYLE_MASTER}\n\n` : ""}Sửa các đoạn sau theo đúng góp ý, trả lại đúng số para của từng đoạn:\n\n${flagged
      .map((f) => `[${f.para}] ${f.text}\nGóp ý: ${f.issues.map((i) => `(${i.kind}) ${i.note}`).join("; ")}`)
      .join("\n\n")}\n\nChỉ trả về đúng ${flagged.length} đoạn đã sửa (giữ nguyên para), không viết lại đoạn nào khác.`,
  };
}

/** Đoạn nối bằng dòng trống trong văn bản gốc → giữ nguyên "\n\n" khi ghép lại; văn bản xuống dòng đơn (không
 * dòng trống, xem `splitParagraphs()`) → ghép lại bằng "\n", không áp "\n\n" làm lệch định dạng gốc. */
function paragraphSeparator(content: string): string {
  return content.split(/\n{2,}/).length > 1 ? "\n\n" : "\n";
}

/**
 * Script Editor viết lại 1 đoạn lỡ chèn xuống dòng → chuẩn hoá về ĐÚNG hình dạng "1 đoạn" theo cách văn bản
 * gốc phân đoạn (`sep` từ `paragraphSeparator`): văn bản gốc dùng dòng trống (`sep === "\n\n"`) thì xuống
 * dòng đơn bên trong 1 đoạn vẫn hợp lệ (xem test Alignment của `factCheckRevisedParagraphs`), chỉ gộp dòng
 * trống (`\n{2,}`) thành 1 dòng; văn bản gốc "mỗi dòng 1 đoạn" (`sep === "\n"`, không có dòng trống nào) thì
 * MỌI xuống dòng bên trong đoạn sửa đều phải xoá (đổi thành khoảng trắng) — còn giữ `\n` nào, khi ghép đoạn
 * này vào cả kịch bản bằng `sep` rồi phân đoạn lại (`splitParagraphs()`), nó sẽ vỡ thành NHIỀU đoạn, lệch số đoạn
 * và lệch chỉ số (`factCheckRevisedParagraphs` dò theo index sẽ phục hồi NHẦM đoạn).
 */
function normalizeRevisedParagraph(text: string, sep: string): string {
  return sep === "\n\n" ? text.replace(/\n{2,}/g, "\n").trim() : text.replace(/\n+/g, " ").trim();
}

/** Đoạn Script Editor trả lại (hoặc fact-check soát xong) có thể rỗng (AI bỏ trống/xoá sạch đoạn) — rỗng thì
 * GIỮ ĐOẠN GỐC, không bao giờ để một mục rỗng lẫn vào kịch bản (mục rỗng làm 2 dấu ghép dính liền nhau, khi
 * phân đoạn lại sẽ mất đúng 1 đoạn, lệch số đoạn và lệch chỉ số các đoạn phía sau). */
function orOriginalIfEmpty(candidate: string, original: string): string {
  return candidate.trim() ? candidate : original;
}

/** Script Editor chỉ sửa đoạn Critic chỉ ra, giữ nguyên số đoạn và nội dung các đoạn không bị góp ý. */
export async function reviseScript(ai: Ai, o: ReviseScriptInput): Promise<string> {
  const paras = splitParagraphs(o.text);
  const byPara = issuesByParagraph(o.issues, paras.length);
  if (!byPara.size) return o.text;
  const flaggedParas = [...byPara.keys()].sort((a, b) => a - b);
  const flagged = flaggedParas.map((para) => ({ para, text: paras[para], issues: byPara.get(para)! }));
  const revision = await ai.generateJson({
    ...reviseScriptPrompt(o.channel, flagged),
    schema: reviseScriptSchema,
    temperature: 0.6,
    task: "story",
    role: "script-editor",
    routes: o.routes,
  });
  // Chỉ nhận đúng đoạn đã hỏi — Script Editor bịa thêm `para` ngoài danh sách flagged thì bỏ, giữ đoạn gốc.
  return mergeRevisedParagraphs({ text: o.text, revisions: revision.paragraphs, editableParas: new Set(flaggedParas) });
}

/** Đầu vào ghép đoạn đã sửa: văn bản gốc, các đoạn sửa theo số đoạn 0-based, và tập đoạn được phép thay (bỏ trống = mọi đoạn). */
export type MergeRevisedParagraphsInput = {
  text: string;
  revisions: readonly z.infer<typeof revisedParagraphSchema>[];
  editableParas?: ReadonlySet<number>;
};

/**
 * Thay các đoạn đã sửa vào văn bản gốc, giữ nguyên số đoạn và cách ngăn đoạn của bản gốc.
 *
 * @remarks
 * Đoạn sửa trỏ ra ngoài biên hoặc ngoài `editableParas` bị bỏ; đoạn sửa rỗng giữ đoạn gốc — để chỉ số các đoạn phía sau không lệch.
 * Không còn đoạn sửa hợp lệ nào thì trả nguyên chuỗi gốc, kể cả khi bản gốc ngăn đoạn bằng nhiều dòng trống.
 */
export function mergeRevisedParagraphs({ text, revisions, editableParas }: MergeRevisedParagraphsInput): string {
  const paras = splitParagraphs(text);
  const sep = paragraphSeparator(text);
  const revisedByPara = new Map(
    revisions
      .filter((p) => p.para >= 0 && p.para < paras.length && (!editableParas || editableParas.has(p.para)))
      .map((p) => [p.para, normalizeRevisedParagraph(p.text, sep)]),
  );
  if (!revisedByPara.size) return text;
  return paras.map((p, i) => orOriginalIfEmpty(revisedByPara.get(i) ?? p, p)).join(sep);
}

/** Kết quả soát sự thật các đoạn Script Editor vừa sửa — `warning` có thì nơi gọi (`editScript`) trả lên cùng. */
type FactCheckRevisionResult = { text: string; warning: string | null };

/**
 * Lịch sử: mỗi đoạn Script Editor vừa sửa được soát sự thật RIÊNG từng đoạn một (KHÔNG gộp nhiều đoạn vào 1
 * lượt rồi tách lại theo dòng trống) — gộp rồi tách dễ lệch ranh giới đoạn khi soát xoá/gộp câu, và một đoạn
 * có xuống dòng đơn bên trong (không phải dòng trống) khi tách lại theo `splitParagraphs()` sẽ vỡ thành nhiều dòng,
 * lấy nhầm đúng dòng đầu. Đoạn nào soát xong CÒN lỗi chưa giải được (`factCheckScript` không định vị được câu
 * sửa) → phục hồi ĐÚNG đoạn gốc (không lưu câu chưa qua soát) và báo cảnh báo, không chặn lưu các đoạn khác.
 */
async function factCheckRevisedParagraphs(ai: Ai, original: string, revised: string, dossierText: string): Promise<FactCheckRevisionResult> {
  const originalParas = splitParagraphs(original);
  const revisedParas = splitParagraphs(revised);
  const changed = revisedParas.map((p, i) => i).filter((i) => revisedParas[i] !== originalParas[i]);
  if (!changed.length) return { text: revised, warning: null };
  // `factCheckScript` nhận TextProvider đủ (có `name`/`lastModel`); `Ai` ở đây chỉ cần generateText/generateJson
  // cho mọi hàm khác của file — ép kiểu tại chỗ gọi thay vì làm chặt `Ai` và vỡ test giả hiện có.
  const provider = ai as unknown as Parameters<typeof factCheckScript>[0];
  const separator = paragraphSeparator(original);
  const next = [...revisedParas];
  let unresolvedCount = 0;
  for (const i of changed) {
    const { script: checked, issues } = await factCheckScript(provider, revisedParas[i], dossierText);
    if (issues.length) {
      next[i] = originalParas[i];
      unresolvedCount++;
    } else {
      next[i] = orOriginalIfEmpty(normalizeRevisedParagraph(checked, separator), originalParas[i]);
    }
  }
  const warning = unresolvedCount ? `Script Editor: ${unresolvedCount} đoạn sửa còn lỗi sự thật sau soát — đã giữ đoạn gốc cho các đoạn đó` : null;
  return { text: next.join(separator), warning };
}

/**
 * Người chấm thay cho Critic mặc định (vd Script Doctor chuyện đời): nhận kịch bản và tuyến AI của vai critic, trả điểm + góp ý
 * theo đoạn. Có thể trả thêm trường riêng (bảng điểm, lý do) — `editScript` giữ nguyên để nơi gọi ghi vào `crew_jobs`.
 */
export type ScriptCritiqueFn = (ai: Ai, o: { text: string; routes: Route[] }) => Promise<ScriptCritique>;

/** Chuỗi AI riêng cho Critic và Script Editor (sổ nhân sự: Critic khác người viết) + hồ sơ tư liệu lịch sử. */
export type EditScriptInput = {
  text: string;
  channel: ChannelId;
  rules: readonly string[];
  critic: Route[];
  scriptEditor: Route[];
  /** Chỉ lịch sử: có thì đoạn Script Editor vừa sửa được soát lại sự thật trước khi trả về. */
  dossierText?: string;
  /** Có thì chấm bằng hàm này thay `critiqueScript` (chuyện đời dùng Script Doctor); `rules` khi đó do hàm tự quản. */
  critique?: ScriptCritiqueFn;
};

/** Kết quả một vòng `editScript` — `critique` null khi Critic chưa kịp chấm (lỗi/hết quota ngay lượt đầu), nơi gọi dùng để ghi `crew_jobs` (score, số issue). */
export type EditScriptResult = {
  text: string;
  warning: string | null;
  critique: ScriptCritique | null;
  criticModel?: string;
  scriptEditorModel?: string;
};

/** Người chấm của một vòng: hàm tiêm vào (`critique`) hoặc Critic mặc định chấm theo `rules`. */
function resolveCritique(o: EditScriptInput): ScriptCritiqueFn {
  return o.critique ?? ((ai, input) => critiqueScript(ai, { text: input.text, channel: o.channel, rules: o.rules, routes: input.routes }));
}

/**
 * Vòng Critic → Script Editor cho cả kịch bản (tối đa 1 lần, khác `polishOpening` chỉ chấm 300 từ đầu và có
 * thể lặp lại). Không góp ý → giữ nguyên. Lịch sử có hồ sơ tư liệu → soát sự thật đoạn vừa sửa. AI lỗi/hết
 * quota giữa chừng → giữ kịch bản gốc kèm cảnh báo, không chặn pipeline.
 */
export async function editScript(ai: Ai, o: EditScriptInput): Promise<EditScriptResult> {
  let critique: ScriptCritique | null = null;
  let criticModel: string | undefined;
  try {
    critique = await resolveCritique(o)(ai, { text: o.text, routes: o.critic });
    criticModel = ai.lastModel;
    if (!critique.issues.length) return { text: o.text, warning: null, critique, criticModel };
    let revised = await reviseScript(ai, { text: o.text, issues: critique.issues, channel: o.channel, routes: o.scriptEditor });
    const scriptEditorModel = revised !== o.text ? ai.lastModel : undefined;
    let warning: string | null = null;
    if (o.channel === "lich-su" && o.dossierText && revised !== o.text) {
      const checked = await factCheckRevisedParagraphs(ai, o.text, revised, o.dossierText);
      revised = checked.text;
      warning = checked.warning;
    }
    return { text: revised, warning, critique, criticModel, scriptEditorModel };
  } catch (e) {
    // Hết quota: ném lại như `polishOpening` (AC-4 review round 1 #4) — nơi gọi (`runScriptCriticRounds`) coi
    // là "pending" (lượt sau chấm lại), KHÔNG được nuốt thành warning rồi biến thành "blocked" vĩnh viễn.
    if (e instanceof QuotaExhaustedError) throw e;
    console.warn("⚠ Critic/Script Editor lỗi — giữ kịch bản gốc:", e instanceof Error ? e.message.slice(0, 200) : e);
    return { text: o.text, warning: `Critic/Script Editor lỗi (${e instanceof Error ? e.message.slice(0, 120) : String(e)}) — giữ kịch bản gốc`, critique, criticModel };
  }
}
