import type { OpeningGateState } from "@/db/schema";
import { QuotaExhaustedError } from "@/lib/ai/gemini";
import { noChargeRoutes } from "@/lib/ai/routing";
import { crewRoutes, loadCrewOverrides } from "@/lib/crew/overrides";
import type { ScriptCritique } from "./editor";
import { critiqueLifeScript, LIFE_DOCTOR_PASS_SCORE, LIFE_DOCTOR_ROUNDS, type LifeDoctorCritique } from "./life-doctor";
import { LIFE_ACTS, LIFE_STYLE_MASTER } from "./life-direction";
import { splitParagraphs } from "./paragraphs";
import type { ScriptCriticOutcome, ScriptCriticRoundInput } from "./script-critic";

type DoctorVerdict = ScriptCritique & Partial<Pick<LifeDoctorCritique, "weakestAct" | "findings" | "reasons" | "bibleConflicts">>;
type GradedDraft = { text: string; verdict: DoctorVerdict; model?: string };

/** Điểm và nhận xét thuộc đúng bản Doctor đã đọc; bản viết lại chưa chấm không được thay bản đã chấm. */
export async function runLifeDoctorRounds(o: ScriptCriticRoundInput): Promise<ScriptCriticOutcome> {
  const overrides = await loadCrewOverrides().catch(() => ({}));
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
      return { text: best.text, gate: { status: "blocked", reason: `${reason} — lịch sử điểm: ${scoreHistory.join(" → ")}` }, warning: null };
    }
    return { text: best?.text ?? o.content, gate, warning: null };
  };
  for (let round = 1; round <= LIFE_DOCTOR_ROUNDS; round++) {
    const criticJob = await o.recorder.start("critic", o.ctx, round);
    let verdict: DoctorVerdict;
    try {
      verdict = await critique(o.ai, { text: candidate, routes: noChargeRoutes(crewRoutes("critic", overrides)) });
    } catch (error) {
      await criticJob.fail(error);
      if (error instanceof QuotaExhaustedError) return finish({ status: "pending", reason: null });
      return finish({ status: "blocked", reason: `Script Doctor lỗi: ${error instanceof Error ? error.message : String(error)}` });
    }
    scoreHistory.push(verdict.score);
    const graded: GradedDraft = { text: candidate, verdict, model: o.ai.lastModel };
    lastGraded = graded;
    if (!best || verdict.score > best.verdict.score) best = graded;
    await criticJob.done({ summary: `Lượt ${round}: ${verdict.score}/100`, score: verdict.score, model: graded.model, output: { ...verdict, scoreHistory: [...scoreHistory] } });
    if (verdict.score >= LIFE_DOCTOR_PASS_SCORE) return finish(null);
    const held: OpeningGateState = { status: "blocked", reason: `Script Doctor chấm ${best.verdict.score}/100 (dưới ${LIFE_DOCTOR_PASS_SCORE}) sau ${round} lượt chấm — chờ chủ kênh duyệt` };
    if (round === LIFE_DOCTOR_ROUNDS) return finish(held);
    const paras = splitParagraphs(candidate);
    const act = verdict.weakestAct;
    if (!act) return finish(held);
    const hasValidActNumber = Number.isInteger(act.act) && act.act >= 1 && act.act <= LIFE_ACTS.length;
    const hasValidParagraphRange = Number.isInteger(act.startPara) && Number.isInteger(act.endPara)
      && act.startPara >= 0 && act.endPara >= act.startPara && act.endPara < paras.length;
    if (!hasValidActNumber || !hasValidParagraphRange) return finish(held);
    const writerJob = await o.recorder.start("writer", o.ctx);
    try {
      const rewritten = await o.ai.generateText({
        system: `Bạn là tác giả chuyện đời. ${LIFE_STYLE_MASTER}`,
        prompt: `Viết lại TOÀN hồi ${act.act}, từ đoạn [${act.startPara}] tới [${act.endPara}] theo phản biện Script Doctor. Chỉ trả nội dung hồi thay thế, không tiêu đề, không sửa các hồi khác. Giữ dữ kiện, nhân vật và nối nhân quả với phần trước/sau.\nHồ sơ truyện: ${o.storyBibleText ?? "Chưa có hồ sơ"}\nLuật: ${o.rules.join("\n")}\nPhản biện: ${JSON.stringify(verdict)}\nKịch bản đã chấm:\n${paras.map((para, index) => `[${index}] ${para}`).join("\n\n")}`,
        routes: noChargeRoutes(crewRoutes("writer", overrides)), role: "writer", task: "story", tier: "quality", maxOutputTokens: 16000,
      });
      if (!rewritten.trim()) {
        await writerJob.returned("Writer trả hồi rỗng — giữ bản đã chấm");
        return finish(held);
      }
      candidate = [...paras.slice(0, act.startPara), rewritten.trim(), ...paras.slice(act.endPara + 1)].join("\n\n");
      await writerJob.done({ summary: `Đã viết lại hồi ${act.act}; chờ Doctor chấm cả truyện`, model: o.ai.lastModel });
      if (candidate === graded.text) return finish(held);
    } catch (error) {
      await writerJob.fail(error);
      if (error instanceof QuotaExhaustedError) return finish({ status: "pending", reason: null });
      return finish(held);
    }
  }
  throw new Error("Doctor rounds must settle within their grading limit");
}
