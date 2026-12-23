import { ownerRewriteInstruction } from "./owner-feedback";
// Script Doctor chuyện đời: người chấm CẢ kịch bản thay Critic chung — thang 100 theo 8 trục, đối chiếu hồ sơ truyện (nếu có),
// cộng thêm kiểm tra máy câu sáo. Tổng điểm do CODE cộng từ các trục đã kẹp (model tự cộng hay sai), không tin `score` model trả.
import { z } from "zod";
import { lazyDescribed } from "./life-schema";
import { scriptCritiqueSchema, type Ai, type Prompt, type ScriptCritique, type ScriptIssue } from "./editor";
import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { promptList, promptText } from "@/lib/prompts/store";
import { lifeScriptRules, LIFE_TARGET_WORDS } from "./life";
import { currentLifeWording, warnStaleLifePrompt } from "./life-wording";
import { titleInBodyIssues } from "./life-story-name";
import { bannedPhraseHits, lifeClichePhrases, lifeClosingIssues } from "./life-anti-template";
import { LIFE_ACT_SHARES, LIFE_DISQUALIFIER_IDS, lifeDisqualifiers, lifeForbiddenTropes, lifeStyleMaster } from "./life-direction";
import { getLifeReference } from "./life-reference";
import { lifeElderIssues, type LifeElderProfile } from "./life-elder";
import { splitParagraphs } from "./paragraphs";
import { LIFE_NARRATION_FIX, LIFE_NARRATION_LOCATION } from "./constants/life-narration.constant";
import { lifeNarrationIssues, lifeNarrationRunIssues } from "./life-narration";

/** Từ điểm này trở lên là đạt, không cần chấm lại — chủ kênh hạ xuống 80 sáng 16/12/2026 (tự đọc và duyệt từng truyện); trước đó chốt 83 tối 12/12/2026 (95 rồi 85 kẹt trần 82–83 sau 4 lượt sửa; Codex chấm được chủ kênh xác nhận chuẩn). */
export const LIFE_DOCTOR_PASS_SCORE = 80;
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
  { id: "plot", max: 20 },
  { id: "escalation", max: 20 },
  { id: "causality", max: 15 },
  { id: "agency", max: 15 },
  { id: "originality", max: 10 },
  { id: "retention", max: 10 },
  { id: "climax", max: 10 },
] as const;

/** Thang chấm hiện hành kèm tiêu chí (tiêu chí lấy từ kho prompt, cùng thứ tự `LIFE_DOCTOR_RUBRIC`). */
export function lifeDoctorCriteria(): { id: LifeDoctorAxisId; max: number; criterion: string }[] {
  warnStaleLifePrompt(LifePromptKey.DoctorCriteria);
  const criteria = promptList(LifePromptKey.DoctorCriteria);

  const wordingOf = (source = "") => currentLifeWording({ source, targetWords: LIFE_TARGET_WORDS });

  return LIFE_DOCTOR_RUBRIC.map((axis, index) => ({ ...axis, criterion: wordingOf(criteria[index]) }));
}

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
/** Mã lỗi loại ngay cho schema zod (dựng lúc import, không cần kho prompt). */
const disqualifierIds = LIFE_DISQUALIFIER_IDS as unknown as [string, ...string[]];
const SEVERITIES = ["critical", "major", "minor"] as const;

/** Một nhận xét của Doctor: vị trí, vấn đề, mức độ và hướng xử lý (chỉ là gợi ý cho tác giả). */
export const lifeDoctorFindingSchema = z.object({
  location: z.string().describe("Vị trí: đoạn số / hồi / đoạn truyện nào"),
  problem: z.string().describe("Vấn đề"),
  severity: z.enum(SEVERITIES).describe("Mức độ nghiêm trọng: critical (lỗi nặng) | major | minor"),
  fix: z.string().describe("Hướng xử lý (gợi ý, không viết lại thay tác giả)"),
});
export type LifeDoctorFinding = z.infer<typeof lifeDoctorFindingSchema>;

/** Trường số nhịp đổi tình thế, mô tả đọc từ kho prompt khi dùng. */
const turnCountSchema = lazyDescribed(() => z.number().int().nonnegative(), LifePromptKey.SchemaDoctorTurnCount);

/** Schema Script Doctor: góp ý theo đoạn như Critic, bỏ `score` (code tự cộng) và thêm bảng điểm, nhận xét có cấu trúc, lỗi loại ngay, chỗ lệch hồ sơ. */
// clean-scan-allow: schema zod khai báo từng trường bằng lời gọi dựng schema, không tách khỏi object literal
export const lifeDoctorSchema = scriptCritiqueSchema.omit({ score: true }).extend({
  turnCount: turnCountSchema,
  weakestAct: z.object({
    act: z.number().int().min(1).max(LIFE_ACT_SHARES.length),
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
export function lifeDoctorRubricText(): string {
  const lines = lifeDoctorCriteria().map((axis) => `- ${axis.id} (tối đa ${axis.max}): ${axis.criterion}`);

  return lines.join("\n");
}

/** Đầu vào prompt Script Doctor: các đoạn kịch bản (đánh số 0-based) và hồ sơ truyện dạng chữ nếu chương có. */
export interface LifeDoctorPromptInput {
  /** Original source paragraphs. */
  paras: readonly string[];
  /** Bible generated from this story. */
  bibleText?: string;
  /** Measured reference lesson, when available. */
  referenceLesson?: string;
  /** Legacy records can explicitly retain their old audience contract. */
  elderAudience?: boolean;
}

/** Prompt Script Doctor: rubric 7 trục, điều cần phát hiện, lỗi loại ngay, luật kênh, mô-típ cấm, hồ sơ (hoặc lời bỏ đối chiếu) và kịch bản đánh số đoạn. */
export function lifeDoctorPrompt({ paras, bibleText, referenceLesson, elderAudience = true }: LifeDoctorPromptInput): Prompt {
  const rules = lifeScriptRules(elderAudience).map((rule, i) => `${i}. ${rule}`).join("\n");
  const tropes = lifeForbiddenTropes().map((trope) => `- ${trope.label}`).join("\n");
  const disqualifiers = lifeDisqualifiers().map((d) => `- ${d.id}: ${d.label}`).join("\n");
  const bibleSection = bibleText ? promptText(LifePromptKey.DoctorBibleSection, { bibleText }) : promptText(LifePromptKey.DoctorNoBibleNote);
  const referenceSection = referenceLesson ? `\n\nBẢN HỌC CẤU TRÚC:\n${referenceLesson}` : "";
  const script = paras.map((p, i) => `[${i}] ${p}`).join("\n\n");
  const prompt = promptText(LifePromptKey.DoctorPrompt, {
    rubric: lifeDoctorRubricText(),
    styleMaster: lifeStyleMaster(),
    detects: promptText(LifePromptKey.DoctorDetects),
    disqualifiers,
    rules,
    tropes,
    bibleSection,
    referenceSection,
    script,
  });

  return { system: promptText(LifePromptKey.DoctorSystem), prompt };
}

/**
 * Kiểm tra máy: mỗi đoạn chứa cụm sáo trong LIFE_CLICHE_PHRASES thành một góp ý "[sáo]" của đoạn đó (không phân biệt hoa thường/NFC-NFD);
 * đoạn kết trùng cụm kết của `previousClosings` (các truyện gần đây) thành một góp ý "[kết lặp]" ở đoạn cuối.
 */
export function lifeDoctorLintIssues(paras: readonly string[], previousClosings: readonly string[] = [], title = ""): ScriptIssue[] {
  const issues: ScriptIssue[] = [];
  for (const [index, para] of paras.entries()) {
    const hits = bannedPhraseHits(para, lifeClichePhrases());
    if (!hits.length) continue;

    const quoted = hits.map((h) => `"${h}"`).join(", ");
    issues.push({ para: index, kind: "emotion", note: promptText(LifePromptKey.DoctorClicheNote, { hits: quoted }) });
  }
  for (const [index, para] of paras.entries()) {
    const [titleIssue] = titleInBodyIssues(para, title);
    if (titleIssue) {
      issues.push({ para: index, kind: "hook", note: `[đọc tiêu đề] ${titleIssue}` });
    }
  }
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
export interface CritiqueLifeScriptInput {
  /** Original body to grade. */
  text: string;
  /** Fresh source bible. */
  bibleText?: string;
  /** Existing closing phrases to avoid repeating. */
  previousClosings?: readonly string[];
  /** Stored identity, independently checked against the body. */
  elderProfile?: LifeElderProfile;
  /** Tiêu đề video: thân không được đọc lại nguyên văn. */
  title?: string;
}

/** Script Doctor chấm cả kịch bản: điểm tổng do code cộng từ bảng điểm (ghi đè `score` model tự tính), góp ý model + lỗi câu sáo. */
export async function critiqueLifeScript(ai: Ai, o: CritiqueLifeScriptInput): Promise<LifeDoctorCritique> {
  const paras = splitParagraphs(o.text);
  const referenceLesson = (await getLifeReference())?.lesson;
  const elderAudience = Boolean(o.elderProfile);
  const request = lifeDoctorPrompt({ paras, bibleText: o.bibleText, referenceLesson, elderAudience });
  const ownerNote = ownerRewriteInstruction.getStore()?.body;
  if (ownerNote) {
    request.system += `\n\nChỉ dẫn ưu tiên cao nhất của chủ kênh\n${ownerNote}`;
  }
  const verdict = await ai.generateJson({
    ...request,
    schema: lifeDoctorSchema,
    temperature: DOCTOR_TEMPERATURE,
    tier: "quality",
    job: "script-critic",
    maxOutputTokens: DOCTOR_MAX_OUTPUT_TOKENS,
  });
  const elderIssues = o.elderProfile ? lifeElderIssues({ profile: o.elderProfile, content: o.text }) : [];
  const elderFindings = elderIssues.map(problem => ({ location: "Người kể/toàn truyện", problem, severity: "critical" as const, fix: "Sửa thân truyện theo hồ sơ người kể đã chốt." }));
  const narrationIssues = lifeNarrationIssues(paras);
  const narrationFindings = narrationIssues.map(problem => ({ location: LIFE_NARRATION_LOCATION, problem, severity: "major" as const, fix: LIFE_NARRATION_FIX }));
  const findings = [...elderFindings, ...narrationFindings, ...verdict.findings];
  const score = lifeDoctorScore(verdict.breakdown, verdict.disqualifiers);
  const elderCapped = elderIssues.length ? Math.min(score, LIFE_DOCTOR_CRITICAL_SCORE_CAP) : score;
  const verifiedScore = narrationIssues.length ? Math.min(elderCapped, LIFE_DOCTOR_PASS_SCORE - 1) : elderCapped;
  const displayedFindings = findings.slice(0, LIST_MAX_ITEMS);
  const reasons = doctorReasons(verdict.disqualifiers, findings);
  const bibleConflicts = trimNotes(verdict.bibleConflicts);
  const lintIssues = [...lifeDoctorLintIssues(paras, o.previousClosings, o.title), ...lifeNarrationRunIssues(paras)];
  const mergedIssues = mergeDoctorIssues(verdict.issues, lintIssues, paras.length);
  const issues = mergedIssues.map(issue => ({ ...issue, excerpt: paras[issue.para].slice(0, REASON_MAX_CHARS) }));
  const critique = { ...verdict, findings: displayedFindings, reasons, bibleConflicts, score: verifiedScore, issues };

  return critique;
}

const SEVERITY_ORDER: Record<LifeDoctorFinding["severity"], number> = { critical: 0, major: 1, minor: 2 };

/** Lý do trừ điểm dạng chữ cho `crew_jobs.output`/Studio: lỗi loại ngay trước, rồi nhận xét từ nặng tới nhẹ ("[mức] vị trí — vấn đề → hướng xử lý"). */
export function doctorReasons(disqualifiers: readonly string[], findings: readonly LifeDoctorFinding[]): string[] {
  const labelOf = (id: string): string => lifeDisqualifiers().find((d) => d.id === id)?.label ?? id;
  const disqualified = disqualifiers.map((id) => promptText(LifePromptKey.DoctorDisqualifiedReason, { label: labelOf(id) }));
  const sorted = [...findings].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
  return trimNotes([...disqualified, ...sorted.map((f) => `[${f.severity}] ${f.location} — ${f.problem} → ${f.fix}`)]);
}

/** Giữ tối đa LIST_MAX_ITEMS ý, mỗi ý cắt ở REASON_MAX_CHARS ký tự (ghi vào crew_jobs.output cho chủ kênh đọc). */
function trimNotes(notes: readonly string[]): string[] {
  return notes.slice(0, LIST_MAX_ITEMS).map((note) => note.slice(0, REASON_MAX_CHARS));
}
