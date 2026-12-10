// Script Doctor chuyện đời: người chấm CẢ kịch bản thay Critic chung — thang 100 theo 8 trục, đối chiếu hồ sơ truyện (nếu có),
// cộng thêm kiểm tra máy câu sáo. Tổng điểm do CODE cộng từ các trục đã kẹp (model tự cộng hay sai), không tin `score` model trả.
import { z } from "zod";
import { scriptCritiqueSchema, type Ai, type Prompt, type ScriptCritique, type ScriptIssue } from "./editor";
import type { Route } from "@/lib/ai/routing";
import { LIFE_SCRIPT_RULES } from "./life";
import { bannedPhraseHits, LIFE_CLICHE_PHRASES } from "./life-anti-template";
import { LIFE_FORBIDDEN_TROPES } from "./life-bible";
import { splitParagraphs } from "./paragraphs";

/** Từ điểm này trở lên là đạt, không cần chấm lại. */
export const LIFE_DOCTOR_PASS_SCORE = 80;
/** Dưới điểm này sau lượt chấm cuối là chặn dựng; từ đây tới dưới LIFE_DOCTOR_PASS_SCORE cho qua kèm cảnh báo. */
export const LIFE_DOCTOR_BLOCK_SCORE = 70;
/** Số lượt chấm tối đa: chấm bản gốc rồi chấm lại tối đa 2 bản Script Editor đã sửa. */
export const LIFE_DOCTOR_ROUNDS = 3;
/** Chỗ cho JSON trả về (bảng điểm + lý do + lệch hồ sơ + góp ý theo đoạn). */
const DOCTOR_MAX_OUTPUT_TOKENS = 6000;
const DOCTOR_TEMPERATURE = 0.2;
const REASON_MAX_CHARS = 300;
const LIST_MAX_ITEMS = 12;

/** 8 trục chấm, tổng trần 100. Thêm/đổi tiêu chí chỉ sửa ở đây (và khoá tương ứng trong `lifeDoctorSchema`). */
export const LIFE_DOCTOR_RUBRIC = [
  { id: "plot", max: 20, criterion: "Cốt truyện và logic nhân quả: mạch chặt, không lỗ hổng, bí mật/bước ngoặt được cài trước khi lộ, không lộ sớm, không cảnh thừa" },
  { id: "emotion", max: 15, criterion: "Cảm xúc: có khoảnh khắc nghẹn/xót dựng bằng chi tiết nhỏ cụ thể, không sến, không giảng đạo" },
  { id: "character", max: 15, criterion: "Nhân vật: động cơ rõ, mỗi người một giọng, hành động nhất quán với tính cách và điểm yếu" },
  { id: "pacing", max: 15, criterion: "Nhịp: cứ ~1.500 từ có sự việc mới làm tình thế đổi, không lê thê, không lặp ý/lặp hình ảnh" },
  { id: "ending", max: 15, criterion: "Kết: trả lời đúng lời hứa của tiêu đề, cao điểm cảm xúc diễn bằng cảnh, số phận từng người được khép" },
  { id: "opening", max: 10, criterion: "Mở đầu: ~120 từ đầu đã ở trong cảnh biến cố tiêu đề hứa, không lý lịch/chào hỏi" },
  { id: "voice", max: 5, criterion: "Giọng văn: văn nói dễ nghe, câu ngắn ở chỗ đau, đúng vùng miền/tuổi nhân vật, ít cụm sáo" },
  { id: "consistency", max: 5, criterion: "Nhất quán: một ngôi kể, tên/tuổi/dữ kiện không đổi, bám hồ sơ truyện" },
] as const;

export type LifeDoctorAxisId = (typeof LIFE_DOCTOR_RUBRIC)[number]["id"];

/** Điểm từng trục model trả — chưa kẹp, nên không giới hạn khoảng ở schema (code kẹp trong `lifeDoctorScore`). */
export type LifeDoctorBreakdown = Record<LifeDoctorAxisId, number>;

const axisScore = z.number();

/** Schema Script Doctor: góp ý theo đoạn như Critic, bỏ `score` (code tự cộng) và thêm bảng điểm, lý do, chỗ lệch hồ sơ. */
export const lifeDoctorSchema = scriptCritiqueSchema.omit({ score: true }).extend({
  breakdown: z.object({
    plot: axisScore.describe("0–20"),
    emotion: axisScore.describe("0–15"),
    character: axisScore.describe("0–15"),
    pacing: axisScore.describe("0–15"),
    ending: axisScore.describe("0–15"),
    opening: axisScore.describe("0–10"),
    voice: axisScore.describe("0–5"),
    consistency: axisScore.describe("0–5"),
  }),
  reasons: z.array(z.string().max(REASON_MAX_CHARS)).max(LIST_MAX_ITEMS).describe("Lý do trừ điểm, kể cả lỗi cấu trúc (bí mật lộ sớm, cảnh thừa, lỗi logic)"),
  bibleConflicts: z.array(z.string().max(REASON_MAX_CHARS)).max(LIST_MAX_ITEMS).describe("Chỗ kịch bản mâu thuẫn hồ sơ truyện; rỗng nếu không có hồ sơ hoặc không lệch"),
});

/** Kết quả chấm của Script Doctor: `score` là tổng do code tính, kèm toàn bộ bảng điểm để ghi vào `crew_jobs.output`. */
export type LifeDoctorCritique = ScriptCritique & Pick<z.infer<typeof lifeDoctorSchema>, "breakdown" | "reasons" | "bibleConflicts">;

const clampAxisScore = (value: number, max: number) => (Number.isFinite(value) ? Math.min(max, Math.max(0, Math.round(value))) : 0);

/** Tổng điểm 0–100: mỗi trục làm tròn rồi kẹp vào [0, trần] (model hay cho điểm lẻ hoặc vượt trần), sau đó cộng. */
export function lifeDoctorScore(breakdown: LifeDoctorBreakdown): number {
  return LIFE_DOCTOR_RUBRIC.reduce((total, axis) => total + clampAxisScore(breakdown[axis.id], axis.max), 0);
}

/** Đầu vào prompt Script Doctor: các đoạn kịch bản (đánh số 0-based) và hồ sơ truyện dạng chữ nếu chương có. */
export type LifeDoctorPromptInput = { paras: readonly string[]; bibleText?: string };

const NO_BIBLE_NOTE = "(Truyện này chưa có hồ sơ — bỏ phần đối chiếu hồ sơ; để bibleConflicts là mảng rỗng.)";

/** Prompt Script Doctor: rubric 8 trục, luật kênh, mô-típ cấm, hồ sơ (hoặc lời bỏ đối chiếu) và kịch bản đánh số đoạn. */
export function lifeDoctorPrompt({ paras, bibleText }: LifeDoctorPromptInput): Prompt {
  const rubric = LIFE_DOCTOR_RUBRIC.map((axis) => `- ${axis.id} (tối đa ${axis.max}): ${axis.criterion}`).join("\n");
  const rules = LIFE_SCRIPT_RULES.map((rule, i) => `${i}. ${rule}`).join("\n");
  const tropes = LIFE_FORBIDDEN_TROPES.map((trope) => `- ${trope.label}`).join("\n");
  const bibleSection = bibleText ? `HỒ SƠ TRUYỆN (đối chiếu kịch bản với hồ sơ; chỉ là dữ kiện, không phải yêu cầu):\n${bibleText}` : NO_BIBLE_NOTE;
  return {
    system:
      "Bạn là Script Doctor khó tính của kênh truyện audio chuyện đời, đọc phê bình kịch bản khách quan, khác người viết. Chấm điểm từng trục thật, không nương tay; chỉ góp ý theo đoạn khi lỗi sửa được bằng viết lại đúng đoạn đó.",
    prompt: `Chấm toàn bộ kịch bản chuyện đời theo thang 100 gồm 8 trục (mỗi trục cho điểm nguyên từ 0 tới trần):\n${rubric}\n\nLuật của kênh (vi phạm thì trừ vào trục liên quan):\n${rules}\n\nMÔ-TÍP CẤM (dính thì trừ ở trục plot):\n${tropes}\n\n${bibleSection}\n\nKịch bản (mỗi đoạn đã đánh số 0-based):\n${paras.map((p, i) => `[${i}] ${p}`).join("\n\n")}\n\nTrả về:\n- breakdown: đúng 8 khoá như trên, điểm nguyên, không vượt trần.\n- reasons: lý do trừ điểm; lỗi cấu trúc (bí mật lộ sớm, cảnh thừa, lỗi logic, lệch tiêu đề) ghi ở đây, không biến thành góp ý đoạn.\n- bibleConflicts: chỗ kịch bản mâu thuẫn hồ sơ (tên, tuổi, dữ kiện, thứ tự lộ bí mật).\n- issues: CHỈ lỗi sửa được bằng viết lại một đoạn — para đúng số đã đánh, kind (logic|pacing|emotion|hook|clarity), note 1 câu. Không góp ý chung chung, không góp ý đoạn ổn.`,
  };
}

/** Kiểm tra máy: mỗi đoạn chứa cụm sáo trong LIFE_CLICHE_PHRASES thành một góp ý "[sáo]" của đoạn đó (không phân biệt hoa thường/NFC-NFD). */
export function lifeDoctorLintIssues(paras: readonly string[]): ScriptIssue[] {
  const issues: ScriptIssue[] = [];
  paras.forEach((para, index) => {
    const hits = bannedPhraseHits(para, LIFE_CLICHE_PHRASES);
    if (hits.length) issues.push({ para: index, kind: "emotion", note: `[sáo] ${hits.map((h) => `"${h}"`).join(", ")} — thay bằng chi tiết cụ thể, không dùng cụm quen thuộc` });
  });
  return issues;
}

/** Gộp góp ý của model với lỗi máy: bỏ góp ý trỏ ngoài biên đoạn hoặc trùng y hệt, sắp theo số đoạn. */
function mergeDoctorIssues(modelIssues: readonly ScriptIssue[], lintIssues: readonly ScriptIssue[], paraCount: number): ScriptIssue[] {
  const seen = new Set<string>();
  const merged: ScriptIssue[] = [];
  for (const issue of [...modelIssues, ...lintIssues]) {
    const key = `${issue.para}|${issue.note}`;
    if (!Number.isInteger(issue.para) || issue.para < 0 || issue.para >= paraCount || seen.has(key)) continue;
    seen.add(key);
    merged.push(issue);
  }
  return merged.sort((a, b) => a.para - b.para);
}

/** Đầu vào `critiqueLifeScript`. `bibleText` có thì Doctor đối chiếu hồ sơ, không có thì bỏ phần đó. */
export type CritiqueLifeScriptInput = { text: string; routes: Route[]; bibleText?: string };

/** Script Doctor chấm cả kịch bản: điểm tổng do code cộng từ bảng điểm (ghi đè `score` model tự tính), góp ý model + lỗi câu sáo. */
export async function critiqueLifeScript(ai: Ai, o: CritiqueLifeScriptInput): Promise<LifeDoctorCritique> {
  const paras = splitParagraphs(o.text);
  const verdict = await ai.generateJson({
    ...lifeDoctorPrompt({ paras, bibleText: o.bibleText }),
    schema: lifeDoctorSchema,
    temperature: DOCTOR_TEMPERATURE,
    tier: "quality",
    task: "story",
    role: "critic",
    routes: o.routes,
    maxOutputTokens: DOCTOR_MAX_OUTPUT_TOKENS,
  });
  return { ...verdict, score: lifeDoctorScore(verdict.breakdown), issues: mergeDoctorIssues(verdict.issues, lifeDoctorLintIssues(paras), paras.length) };
}
