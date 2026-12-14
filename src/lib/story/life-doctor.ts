// Script Doctor chuyện đời: người chấm CẢ kịch bản thay Critic chung — thang 100 theo 8 trục, đối chiếu hồ sơ truyện (nếu có),
// cộng thêm kiểm tra máy câu sáo. Tổng điểm do CODE cộng từ các trục đã kẹp (model tự cộng hay sai), không tin `score` model trả.
import { z } from "zod";
import { scriptCritiqueSchema, type Ai, type Prompt, type ScriptCritique, type ScriptIssue } from "./editor";
import { LIFE_SCRIPT_RULES } from "./life";
import { bannedPhraseHits, LIFE_CLICHE_PHRASES, lifeClosingIssues } from "./life-anti-template";
import { LIFE_ACTS, LIFE_DISQUALIFIERS, LIFE_FORBIDDEN_TROPES, LIFE_STYLE_MASTER } from "./life-direction";
import { getLifeReference } from "./life-reference";
import { splitParagraphs } from "./paragraphs";

/** Từ điểm này trở lên là đạt, không cần chấm lại — chủ kênh chốt 83 tối 12/12/2026 (95 rồi 85 kẹt trần 82–83 sau 4 lượt sửa; Codex chấm được chủ kênh xác nhận chuẩn). */
export const LIFE_DOCTOR_PASS_SCORE = 83;
/** Mốc hiển thị điểm thấp trong Studio, đồng thời xác định trần điểm cho lỗi loại ngay. */
export const LIFE_DOCTOR_BLOCK_SCORE = 70;
/** Trần điểm khi dính lỗi "loại ngay": ngay dưới ngưỡng chặn nên sửa theo đoạn không kéo lên được, kịch bản trượt. */
export const LIFE_DOCTOR_CRITICAL_SCORE_CAP = LIFE_DOCTOR_BLOCK_SCORE - 1;
/** Số lượt sửa tối đa sau lượt chấm bản gốc: mỗi lượt sửa toàn truyện theo lỗi critical/major (hoặc viết lại hồi yếu nhất) rồi chấm lại. */
export const LIFE_DOCTOR_MAX_ROUNDS = 3;
export const LIFE_DOCTOR_ROUNDS = 1 + LIFE_DOCTOR_MAX_ROUNDS;
/** Chỗ cho JSON trả về (bảng điểm + lý do + lệch hồ sơ + góp ý theo đoạn). */
const DOCTOR_MAX_OUTPUT_TOKENS = 6000;
const DOCTOR_TEMPERATURE = 0.2;
const REASON_MAX_CHARS = 300;
const LIST_MAX_ITEMS = 12;

/**
 * 7 trục chấm, tổng trần 100 — thang định hướng 11/12/2026 (cốt truyện 20, xung đột và leo thang 20, logic và nhân quả 15,
 * tính chủ động của nhân vật chính 15, nguyên bản 10, giữ chân 10, cao trào và giải toả 10). Thêm/đổi tiêu chí chỉ sửa ở đây
 * (và khoá tương ứng trong `lifeDoctorSchema`).
 */
export const LIFE_DOCTOR_RUBRIC = [
  { id: "plot", max: 20, criterion: "Chất lượng cốt truyện: tiền đề và xung đột trung tâm đủ lớn, mỗi hồi có diễn biến làm tình thế đổi, động cơ các bên thuyết phục, phản diện nhiều chiều, không dựa vào một cú twist cuối" },
  { id: "escalation", max: 20, criterion: "Xung đột và mức độ leo thang: 4–5 lần đối đầu thực sự, mỗi lần đổi ít nhất một yếu tố (quyền lực, quan hệ, lợi ích, thông tin, rủi ro, lựa chọn, cái giá), lần sau là hệ quả của lần trước, không lặp một kiểu cãi to dần" },
  { id: "causality", max: 15, criterion: "Logic và nhân quả: mâu thuẫn phát triển từ lựa chọn của nhân vật chứ không từ trùng hợp, không gượng ép, tình tiết ức chế đều có giá trị, không lỗ hổng, không lộ sớm" },
  { id: "agency", max: 15, criterion: "Tính chủ động của nhân vật chính: quan sát, suy nghĩ, lựa chọn, phản kháng; bước ngoặt lớn nhất xuất phát từ hành động của họ, không chỉ chịu đựng / nhẫn nhịn / chờ giải cứu / chờ bí mật lộ ra" },
  { id: "originality", max: 10, criterion: "Tính nguyên bản: không trùng cốt truyện tác phẩm trước; TRỪ ĐIỂM mô-típ bí mật sau đám tang, di vật, lá thư, sổ tiết kiệm, hy sinh âm thầm nếu dùng theo công thức quen thuộc; khó đoán mà vẫn hợp lý" },
  { id: "retention", max: 10, criterion: "Khả năng giữ chân: video đã mở bằng đoạn trích cao trào (teaser) rồi câu nối nên thân KHÔNG cần mở bằng cảnh mà tiêu đề nói tới và KHÔNG lặp cảnh cao trào ở đầu thân; thân mở bằng đúng thời điểm câu nối dẫn về, có xung đột hoặc biến cố sớm (trước ~1300 ký tự đầu), luôn có câu hỏi muốn biết tiếp, đếm các sự việc thực sự làm tình thế đổi trong kịch bản và ghi vào turnCount (mỗi sự việc tính một lần); dưới 10 nhịp thì trừ ít nhất 2 điểm trục retention và nêu rõ trong axisReasons.retention, không cảnh thừa, không câu giờ, không lặp thông tin/cảm xúc/lời thoại" },
  { id: "climax", max: 10, criterion: "Cao trào và sự giải toả: cao trào tương xứng với xung đột, do nhân vật chính tạo ra; hậu quả thực tế cho người gây xung đột; kết giải toả tương xứng, dư âm tự nhiên, không giảng đạo" },
] as const;

/** Thang 8 trục cũ (10/12/2026): chỉ để Studio đọc điểm đã lưu — Doctor không còn chấm theo thang này. */
export const LIFE_DOCTOR_LEGACY_RUBRIC = [
  { id: "plot", max: 20 },
  { id: "character", max: 15 },
  { id: "causality", max: 15 },
  { id: "retention", max: 15 },
  { id: "emotion", max: 15 },
  { id: "originality", max: 10 },
  { id: "dialogue", max: 5 },
  { id: "ending", max: 5 },
] as const;

export type LifeDoctorAxisId = (typeof LIFE_DOCTOR_RUBRIC)[number]["id"];

/** Điểm từng trục model trả — chưa kẹp, nên không giới hạn khoảng ở schema (code kẹp trong `lifeDoctorScore`). */
export type LifeDoctorBreakdown = Record<LifeDoctorAxisId, number>;

/** Thang tương ứng với các khoá của bảng điểm đã lưu: thang hiện hành, thang 8 trục cũ, hoặc null nếu không khớp thang nào. */
export function lifeDoctorRubricFor(breakdown: Readonly<Record<string, number>>): readonly { id: string; max: number }[] | null {
  const keys = Object.keys(breakdown).sort().join(",");
  for (const rubric of [LIFE_DOCTOR_RUBRIC, LIFE_DOCTOR_LEGACY_RUBRIC]) {
    if (rubric.map((axis) => axis.id).sort().join(",") === keys) return rubric;
  }
  return null;
}

const axisScore = z.number();
const disqualifierIds = LIFE_DISQUALIFIERS.map((d) => d.id) as [string, ...string[]];
const SEVERITIES = ["critical", "major", "minor"] as const;

/** Một nhận xét của Doctor: vị trí, vấn đề, mức độ, hướng xử lý (gợi ý — quyền quyết định cách sửa thuộc về tác giả). */
export const lifeDoctorFindingSchema = z.object({
  location: z.string().describe("Vị trí: đoạn số / hồi / đoạn truyện nào"),
  problem: z.string().describe("Vấn đề"),
  severity: z.enum(SEVERITIES).describe("Mức độ nghiêm trọng: critical (lỗi nặng) | major | minor"),
  fix: z.string().describe("Hướng xử lý (gợi ý, không viết lại thay tác giả)"),
});
export type LifeDoctorFinding = z.infer<typeof lifeDoctorFindingSchema>;

/** Schema Script Doctor: góp ý theo đoạn như Critic, bỏ `score` (code tự cộng) và thêm bảng điểm, nhận xét có cấu trúc, lỗi loại ngay, chỗ lệch hồ sơ. */
export const lifeDoctorSchema = scriptCritiqueSchema.omit({ score: true }).extend({
  turnCount: z.number().int().nonnegative().describe("Số sự việc thực sự làm tình thế đổi trong kịch bản"),
  weakestAct: z.object({
    act: z.number().int().min(1).max(LIFE_ACTS.length),
    startPara: z.number().int().nonnegative(),
    endPara: z.number().int().nonnegative(),
  }).nullable().describe("Hồi yếu nhất cần viết lại: số hồi, đoạn đầu và cuối (0-based, gồm cả hai đầu); null chỉ khi không xác định được ranh giới"),
  axisReasons: z.object(Object.fromEntries(LIFE_DOCTOR_RUBRIC.map(axis => [axis.id, z.string()]))),
  issues: z.array(scriptCritiqueSchema.shape.issues.element.extend({ act: z.number().int().positive().nullable().describe("Hồi chứa đoạn nếu văn bản xác định rõ, nếu không trả null") })),
  breakdown: z.object({
    plot: axisScore.describe("0–20"),
    escalation: axisScore.describe("0–20"),
    causality: axisScore.describe("0–15"),
    agency: axisScore.describe("0–15"),
    originality: axisScore.describe("0–10"),
    retention: axisScore.describe("0–10"),
    climax: axisScore.describe("0–10"),
  }),
  // Không đặt .max ở schema: một nhận xét dài quá sẽ bắt model chấm lại CẢ kịch bản (~20k token) chỉ vì định dạng — code cắt ở `trimNotes`.
  findings: z.array(lifeDoctorFindingSchema).describe(`Nhận xét (tối đa ${LIST_MAX_ITEMS}), mỗi cái đủ vị trí / vấn đề / mức độ / hướng xử lý; lỗi cấu trúc ghi ở đây, không biến thành góp ý đoạn`),
  disqualifiers: z.array(z.enum(disqualifierIds)).describe("id các lỗi LOẠI NGAY mà kịch bản mắc; mảng rỗng nếu không mắc"),
  bibleConflicts: z.array(z.string()).describe(`Chỗ kịch bản mâu thuẫn hồ sơ truyện (tối đa ${LIST_MAX_ITEMS} ý); rỗng nếu không có hồ sơ hoặc không lệch`),
});

/** Kết quả chấm của Script Doctor: `score` là tổng do code tính (trần dưới ngưỡng chặn nếu dính lỗi loại ngay), `reasons` dựng từ lỗi loại ngay + nhận xét. */
export type LifeDoctorCritique = Omit<ScriptCritique, "issues"> & {
  issues: (ScriptIssue & { excerpt: string; act?: number | null })[];
} & Pick<z.infer<typeof lifeDoctorSchema>, "turnCount" | "axisReasons" | "breakdown" | "findings" | "disqualifiers" | "bibleConflicts" | "weakestAct"> & { reasons: string[] };

/** Điểm một trục làm tròn rồi kẹp vào [0, trần] — dùng chung cho tổng điểm và bảng điểm trên Studio. */
export const clampAxisScore = (value: number, max: number) => (Number.isFinite(value) ? Math.min(max, Math.max(0, Math.round(value))) : 0);

/** Tổng điểm 0–100: mỗi trục làm tròn rồi kẹp vào [0, trần] (model hay cho điểm lẻ hoặc vượt trần), sau đó cộng; dính lỗi loại ngay thì không vượt LIFE_DOCTOR_CRITICAL_SCORE_CAP. */
export function lifeDoctorScore(breakdown: LifeDoctorBreakdown, disqualifiers: readonly string[] = []): number {
  const total = LIFE_DOCTOR_RUBRIC.reduce((sum, axis) => sum + clampAxisScore(breakdown[axis.id], axis.max), 0);
  return disqualifiers.length ? Math.min(total, LIFE_DOCTOR_CRITICAL_SCORE_CAP) : total;
}

/** Bảng 7 trục dạng chữ cho prompt chấm: mỗi dòng "- id (tối đa N): tiêu chí" — dùng chung bởi Script Doctor và Outline Doctor để cùng một thước. */
export const lifeDoctorRubricText = () => LIFE_DOCTOR_RUBRIC.map((axis) => `- ${axis.id} (tối đa ${axis.max}): ${axis.criterion}`).join("\n");

/** Đầu vào prompt Script Doctor: các đoạn kịch bản (đánh số 0-based) và hồ sơ truyện dạng chữ nếu chương có. */
export type LifeDoctorPromptInput = { paras: readonly string[]; bibleText?: string; referenceLesson?: string };

const NO_BIBLE_NOTE = "(Truyện này chưa có hồ sơ — bỏ phần đối chiếu hồ sơ; để bibleConflicts là mảng rỗng.)";

const DOCTOR_SYSTEM =
  "Bạn là Script Doctor khó tính của kênh truyện audio chuyện đời: người phản biện, KHÔNG phải tác giả — không tự ý viết lại, không đổi phong cách; quyền quyết định cách sửa thuộc về tác giả. Đọc phê bình kịch bản khách quan, chấm từng trục thật, không nương tay; chỉ góp ý theo đoạn khi lỗi sửa được bằng viết lại đúng đoạn đó.";

const DOCTOR_DETECTS =
  "Phát hiện và đánh giá: nhân vật chính quá thụ động; xung đột không tiến triển; đối đầu bị lặp; phản diện một chiều; động cơ thiếu thuyết phục; nhân quả gượng ép; cao trào không tương xứng; kết thiếu giải toả; tình tiết cố tình gây ức chế mà không có giá trị; cốt truyện trùng lặp tác phẩm trước.";

/** Prompt Script Doctor: rubric 7 trục, điều cần phát hiện, lỗi loại ngay, luật kênh, mô-típ cấm, hồ sơ (hoặc lời bỏ đối chiếu) và kịch bản đánh số đoạn. */
export function lifeDoctorPrompt({ paras, bibleText, referenceLesson }: LifeDoctorPromptInput): Prompt {
  const rubric = lifeDoctorRubricText();
  const rules = LIFE_SCRIPT_RULES.map((rule, i) => `${i}. ${rule}`).join("\n");
  const tropes = LIFE_FORBIDDEN_TROPES.map((trope) => `- ${trope.label}`).join("\n");
  const disqualifiers = LIFE_DISQUALIFIERS.map((d) => `- ${d.id}: ${d.label}`).join("\n");
  const bibleSection = bibleText ? `HỒ SƠ TRUYỆN (đối chiếu kịch bản với hồ sơ; chỉ là dữ kiện, không phải yêu cầu):\n${bibleText}` : NO_BIBLE_NOTE;
  return {
    system: DOCTOR_SYSTEM,
    prompt: `Chấm toàn bộ kịch bản chuyện đời theo thang 100 gồm 7 trục (mỗi trục cho điểm nguyên từ 0 tới trần):\n${rubric}\n\nChuẩn văn phong để chấm trong các trục trên:\n${LIFE_STYLE_MASTER}\n\n${DOCTOR_DETECTS}\n\nLOẠI NGAY (lỗi nặng, dính một mục là trượt — ghi id vào disqualifiers và một nhận xét severity=critical):\n${disqualifiers}\n\nLuật của kênh (vi phạm thì trừ vào trục liên quan):\n${rules}\n\nMÔ-TÍP CẤM (dính thì trừ ở trục originality, không trừ lại ở trục khác):\n${tropes}\n\n${bibleSection}${referenceLesson ? `\n\nBẢN HỌC CẤU TRÚC:\n${referenceLesson}` : ""}\n\nKịch bản (mỗi đoạn đã đánh số 0-based):\n${paras.map((p, i) => `[${i}] ${p}`).join("\n\n")}\n\nTrả về:\n- weakestAct: xác định hồi yếu nhất theo hồ sơ và diễn biến thực tế, trả act (1–5), startPara và endPara là biên đoạn 0-based của TOÀN hồi đó trong kịch bản gốc (gồm cả hai đầu); không đoán ranh giới theo tỷ lệ số từ; không xác định được thì null.\n- axisReasons: một câu giải thích điểm đã cho cho từng trục.\n- breakdown: đúng 7 khoá như trên, điểm nguyên, không vượt trần.\n- findings: mỗi nhận xét đủ location (đoạn/hồi), problem, severity (critical|major|minor), fix (hướng xử lý, gợi ý — không viết lại thay tác giả); lỗi cấu trúc (bí mật lộ sớm, cảnh thừa, lỗi logic, lệch tiêu đề) ghi ở đây, không biến thành góp ý đoạn.\n- disqualifiers: id các lỗi LOẠI NGAY mắc phải (rỗng nếu không).\n- bibleConflicts: chỗ kịch bản mâu thuẫn hồ sơ (tên, tuổi, dữ kiện, thứ tự lộ bí mật).\n- issues: CHỈ lỗi sửa được bằng viết lại một đoạn — para đúng số đã đánh, kind (logic|pacing|emotion|hook|clarity), note 1 câu. Không góp ý chung chung, không góp ý đoạn ổn.`,
  };
}

/**
 * Kiểm tra máy: mỗi đoạn chứa cụm sáo trong LIFE_CLICHE_PHRASES thành một góp ý "[sáo]" của đoạn đó (không phân biệt hoa thường/NFC-NFD);
 * đoạn kết trùng cụm kết của `previousClosings` (các truyện gần đây) thành một góp ý "[kết lặp]" ở đoạn cuối.
 */
export function lifeDoctorLintIssues(paras: readonly string[], previousClosings: readonly string[] = []): ScriptIssue[] {
  const issues: ScriptIssue[] = [];
  paras.forEach((para, index) => {
    const hits = bannedPhraseHits(para, LIFE_CLICHE_PHRASES);
    if (hits.length) issues.push({ para: index, kind: "emotion", note: `[sáo] ${hits.map((h) => `"${h}"`).join(", ")} — thay bằng chi tiết cụ thể, không dùng cụm quen thuộc` });
  });
  const [closingIssue] = lifeClosingIssues(paras.join("\n\n"), previousClosings);
  if (closingIssue && paras.length) issues.push({ para: paras.length - 1, kind: "hook", note: `[kết lặp] ${closingIssue}` });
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

/** Đầu vào `critiqueLifeScript`. `bibleText` có thì Doctor đối chiếu hồ sơ, không có thì bỏ phần đó; `previousClosings`: đoạn kết các truyện gần đây để bắt kết lặp. */
export type CritiqueLifeScriptInput = { text: string; bibleText?: string; previousClosings?: readonly string[] };

/** Script Doctor chấm cả kịch bản: điểm tổng do code cộng từ bảng điểm (ghi đè `score` model tự tính), góp ý model + lỗi câu sáo. */
export async function critiqueLifeScript(ai: Ai, o: CritiqueLifeScriptInput): Promise<LifeDoctorCritique> {
  const paras = splitParagraphs(o.text);
  const verdict = await ai.generateJson({
    ...lifeDoctorPrompt({ paras, bibleText: o.bibleText, referenceLesson: (await getLifeReference())?.lesson }),
    schema: lifeDoctorSchema,
    temperature: DOCTOR_TEMPERATURE,
    tier: "quality",
    job: "script-critic",
    maxOutputTokens: DOCTOR_MAX_OUTPUT_TOKENS,
  });
  return {
    ...verdict,
    findings: verdict.findings.slice(0, LIST_MAX_ITEMS),
    reasons: doctorReasons(verdict.disqualifiers, verdict.findings),
    bibleConflicts: trimNotes(verdict.bibleConflicts),
    score: lifeDoctorScore(verdict.breakdown, verdict.disqualifiers),
    issues: mergeDoctorIssues(verdict.issues, lifeDoctorLintIssues(paras, o.previousClosings), paras.length).map(issue => ({
      ...issue, excerpt: paras[issue.para].slice(0, REASON_MAX_CHARS),
    })),
  };
}

const SEVERITY_ORDER: Record<LifeDoctorFinding["severity"], number> = { critical: 0, major: 1, minor: 2 };

/** Lý do trừ điểm dạng chữ cho `crew_jobs.output`/Studio: lỗi loại ngay trước, rồi nhận xét từ nặng tới nhẹ ("[mức] vị trí — vấn đề → hướng xử lý"). */
export function doctorReasons(disqualifiers: readonly string[], findings: readonly LifeDoctorFinding[]): string[] {
  const disqualified = disqualifiers.map((id) => `[LOẠI NGAY] ${LIFE_DISQUALIFIERS.find((d) => d.id === id)?.label ?? id}`);
  const sorted = [...findings].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
  return trimNotes([...disqualified, ...sorted.map((f) => `[${f.severity}] ${f.location} — ${f.problem} → ${f.fix}`)]);
}

/** Giữ tối đa LIST_MAX_ITEMS ý, mỗi ý cắt ở REASON_MAX_CHARS ký tự (ghi vào crew_jobs.output cho chủ kênh đọc). */
function trimNotes(notes: readonly string[]): string[] {
  return notes.slice(0, LIST_MAX_ITEMS).map((note) => note.slice(0, REASON_MAX_CHARS));
}
