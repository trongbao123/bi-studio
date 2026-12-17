import { ownerRewriteInstruction } from "./owner-feedback";
import type { OpeningGateState } from "@/db/schema";
import { QuotaExhaustedError } from "@/lib/ai/gemini";
import type { ScriptCritique } from "./editor";
import { critiqueLifeScript, LIFE_DOCTOR_PASS_SCORE, LIFE_DOCTOR_ROUNDS, type LifeDoctorCritique } from "./life-doctor";
import { reviseLifeScriptByAct, type LifeActSegment } from "./life-doctor-act-revision";
import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { promptText } from "@/lib/prompts/store";
import { lifeActs, lifeStyleMaster } from "./life-direction";
import { splitParagraphs } from "./paragraphs";
import { wordCount } from "./prompts";
import { previewOf, reportWriteProgress } from "./write-progress";
import { WriteProgressStep } from "./enums/WriteProgressStep.enum";
import type { ScriptCriticOutcome, ScriptCriticRoundInput } from "./script-critic";

type DoctorVerdict = ScriptCritique & Partial<Pick<LifeDoctorCritique, "weakestAct" | "findings" | "reasons" | "bibleConflicts">>;
/** Bản đã chấm. */
interface GradedDraft {
  /** Nội dung bản được chấm. */
  text: string;
  /** Điểm và nhận xét của Doctor cho bản này. */
  verdict: DoctorVerdict;
  /** Model đã chấm. */
  model?: string;
  /** Vòng chấm, đếm từ 1. */
  round: number;
}

/** Điểm và nhận xét thuộc đúng bản Doctor đã đọc; bản viết lại chưa chấm không được thay bản đã chấm. */
export async function runLifeDoctorRounds(o: ScriptCriticRoundInput): Promise<ScriptCriticOutcome> {
  const critique = o.critique ?? critiqueLifeScript;
  const scoreHistory: number[] = [];
  let candidate = o.content;
  let best: GradedDraft | null = null;
  let lastGraded: GradedDraft | null = null;
  const finish = async (gate: OpeningGateState | null): Promise<ScriptCriticOutcome> => {
    if (best && best !== lastGraded) {
      const selected = await o.recorder.start("critic", o.ctx);
      await selected.done({ summary: `Giữ bản đã chấm ${best.verdict.score}/100`, score: best.verdict.score, model: best.model, output: { ...best.verdict, scoreHistory } });
    }
    if (best && gate) {
      const reason = gate.reason ?? `Script Doctor chấm ${best.verdict.score}/100 — hết quota, giữ bản đã chấm, chờ chủ kênh duyệt`;
      const kept = `giữ bản vòng ${best.round} (điểm ${best.verdict.score})`;
      const heldGate: OpeningGateState = { status: "blocked", reason: `${reason} — lịch sử điểm: ${scoreHistory.join(" → ")}; ${kept}` };

      return { text: best.text, gate: heldGate, warning: null };
    }
    return { text: best?.text ?? o.content, gate, warning: null };
  };
  for (let round = 1; round <= LIFE_DOCTOR_ROUNDS; round++) {
    await reportWriteProgress(o.ctx.chapterId, { step: WriteProgressStep.Doctor, detail: null, doctorScores: [...scoreHistory], words: wordCount(candidate), preview: previewOf(candidate) });
    const criticJob = await o.recorder.start("critic", o.ctx, round);
    let verdict: DoctorVerdict;
    try {
      verdict = await critique(o.ai, { text: candidate });
    } catch (error) {
      await criticJob.fail(error);
      if (error instanceof QuotaExhaustedError) return finish({ status: "pending", reason: null });
      return finish({ status: "blocked", reason: `Script Doctor lỗi: ${error instanceof Error ? error.message : String(error)}` });
    }
    scoreHistory.push(verdict.score);
    o.onGrade?.(verdict.score);
    await reportWriteProgress(o.ctx.chapterId, { doctorScores: [...scoreHistory] });
    const graded: GradedDraft = { text: candidate, verdict, model: o.ai.lastModel, round };
    lastGraded = graded;
    if (!best || verdict.score > best.verdict.score) best = graded;
    await criticJob.done({ summary: `Lượt ${round}: ${verdict.score}/100`, score: verdict.score, model: graded.model, output: { ...verdict, scoreHistory: [...scoreHistory] } });
    if (verdict.score >= LIFE_DOCTOR_PASS_SCORE) return finish(null);
    const held: OpeningGateState = { status: "blocked", reason: `Script Doctor chấm ${best.verdict.score}/100 (dưới ${LIFE_DOCTOR_PASS_SCORE}) sau ${round} lượt chấm — chờ chủ kênh duyệt` };
    if (round === LIFE_DOCTOR_ROUNDS) return finish(held);
    const writerJob = await o.recorder.start("writer", o.ctx);
    try {
      const revised = await reviseGradedDraft({ input: o, draft: graded, round });
      if (!revised) {
        await writerJob.returned("Writer không sửa được — giữ bản đã chấm");
        return finish(held);
      }
      candidate = revised.text;
      await writerJob.done({ summary: `${revised.summary}; chờ Doctor chấm cả truyện`, model: o.ai.lastModel });
    } catch (error) {
      await writerJob.fail(error);
      if (error instanceof QuotaExhaustedError) return finish({ ...held, reason: `${held.reason} — hết quota AI sửa truyện` });
      return finish(held);
    }
  }
  throw new Error("Doctor rounds must settle within their grading limit");
}

type RevisedDraft = { text: string; summary: string };

/** Đầu vào sửa bản đã chấm. */
type ReviseGradedDraftInput = {
  /** Đầu vào vòng Doctor. */
  input: ScriptCriticRoundInput;
  /** Bản đã chấm cùng phản biện. */
  draft: GradedDraft;
  /** Vòng chấm hiện tại, đếm từ 1. */
  round: number;
};

/**
 * Sửa bản đã chấm cho lượt chấm sau: ưu tiên sửa từng hồi có lỗi critical/major (mỗi hồi một lượt nhỏ); không đổi được chữ nào hoặc lỗi AI (trừ hết quota) thì viết lại hồi yếu nhất.
 *
 * @returns `null` khi cả hai cách đều không cho ra bản khác bản đã chấm.
 * @throws `QuotaExhaustedError` khi hết quota, và lỗi AI của bước viết lại hồi — nơi gọi giữ bản đã chấm.
 */
async function reviseGradedDraft({ input, draft, round }: ReviseGradedDraftInput): Promise<RevisedDraft | null> {
  try {
    const reportSegment = (segment: LifeActSegment) => reportWriteProgress(input.ctx.chapterId, { step: WriteProgressStep.Doctor, detail: doctorSegmentDetail(round, segment) });
    const revised = await reviseLifeScriptByAct(input.ai, {
      text: draft.text, notes: draft.verdict, storyBibleText: input.storyBibleText, rules: input.rules, onSegment: reportSegment,
    });
    if (revised !== draft.text) return { text: revised, summary: "Đã sửa theo hồi các lỗi Doctor chỉ ra" };
  } catch (error) {
    // Hết quota thì tuyến viết lại hồi (cùng gói) cũng hết — dừng; lỗi khác (JSON sai, bị cắt) vẫn còn cách viết lại hồi.
    if (error instanceof QuotaExhaustedError) throw error;

    const reason = error instanceof Error ? error.message : String(error);
    console.warn("⚠ Sửa theo hồi lỗi, lùi về viết lại hồi yếu nhất:", reason);
  }

  return rewriteWeakestAct({ input, draft, round });
}

/** Dòng tiến độ: vòng Doctor và hồi đang sửa (kèm phần khi hồi dài bị cắt). */
function doctorSegmentDetail(round: number, segment: LifeActSegment): string {
  const part = segment.parts > 1 ? ` (phần ${segment.part}/${segment.parts})` : "";

  return `Doctor vòng ${round} – sửa hồi ${segment.act}${part}`;
}

/** Viết lại hồi yếu nhất theo Doctor; `null` khi ranh giới hồi không hợp lệ hoặc Writer không trả bản khác. */
async function rewriteWeakestAct({ input, draft }: ReviseGradedDraftInput): Promise<RevisedDraft | null> {
  const paras = splitParagraphs(draft.text);
  const act = draft.verdict.weakestAct;
  if (!act) return null;

  const hasValidActNumber = Number.isInteger(act.act) && act.act >= 1 && act.act <= lifeActs().length;
  const hasValidParagraphRange = Number.isInteger(act.startPara) && Number.isInteger(act.endPara)
    && act.startPara >= 0 && act.endPara >= act.startPara && act.endPara < paras.length;
  if (!hasValidActNumber || !hasValidParagraphRange) return null;

  const styleMaster = lifeStyleMaster();
  const script = paras.map((para, index) => `[${index}] ${para}`).join("\n\n");
  const bibleText = input.storyBibleText ?? "Chưa có hồ sơ";
  const rules = input.rules.join("\n");
  const critique = JSON.stringify(draft.verdict);
  const range = { act: String(act.act), startPara: String(act.startPara), endPara: String(act.endPara) };
  const prompt = promptText(LifePromptKey.RewriteActPrompt, { ...range, bibleText, rules, critique, script });
  const ownerNote = ownerRewriteInstruction.getStore()?.body;
  const doctorSystem = promptText(LifePromptKey.RewriteActSystem, { styleMaster });
  const priorityInstruction = ownerNote ? `\n\nChỉ dẫn ưu tiên cao nhất của chủ kênh\n${ownerNote}` : "";
  const rewritten = await input.ai.generateText({
    system: doctorSystem + priorityInstruction,
    prompt,
    job: "script-doctor", tier: "quality", maxOutputTokens: 16000,
  });
  if (!rewritten?.trim()) return null;
  const text = [...paras.slice(0, act.startPara), rewritten.trim(), ...paras.slice(act.endPara + 1)].join("\n\n");
  if (text === draft.text) return null;
  return { text, summary: `Đã viết lại hồi ${act.act}` };
}
