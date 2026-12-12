// Vòng chấm + sửa DÀN Ý chuyện đời trước khi viết: Outline Doctor chấm hồ sơ nháp, dưới ngưỡng thì Architect sửa rồi chấm lại.
// Không bao giờ ném lỗi và không chặn viết — lỗi AI/hết quota/hết lượt đều trả bản tốt nhất đã có (hoặc bản nháp gốc).
import { noChargeRoutes } from "@/lib/ai/routing";
import type { TextProvider } from "@/lib/ai/types";
import { crewRoutes, loadCrewOverrides, type CrewOverrides } from "@/lib/crew/overrides";
import type { CrewJobCtx, CrewRecorder } from "../../../pipeline/crew";
import type { LifeStoryBibleDraft } from "./life-bible";
import { LIFE_DOCTOR_PASS_SCORE } from "./life-doctor";
import { critiqueLifeOutline, reviseLifeStoryBible, type LifeOutlineVerdict } from "./life-outline-doctor";

export type { LifeOutlineVerdict as OutlineVerdict };

/** Số lượt sửa dàn ý tối đa sau lượt chấm bản nháp. */
const LIFE_OUTLINE_MAX_REVISIONS = 3;
/** Số lượt chấm dàn ý tối đa: bản nháp + mỗi bản sau một lượt sửa. */
export const LIFE_OUTLINE_ROUNDS = 1 + LIFE_OUTLINE_MAX_REVISIONS;

/** Vì sao vòng dừng: `passed` đạt ngưỡng · `round-limit` hết lượt mà vẫn dưới ngưỡng · `stopped` lỗi AI/hết quota hoặc không còn lỗi critical/major để sửa. */
export type LifeOutlineEnding = "passed" | "round-limit" | "stopped";

/** Kết quả vòng: bản tốt nhất, điểm của đúng bản đó (null khi chưa chấm được lượt nào) và lịch sử điểm mọi lượt đã chấm. */
export type LifeOutlineOutcome = { bible: LifeStoryBibleDraft; score: number | null; scoreHistory: number[]; ending: LifeOutlineEnding };

/** Đầu vào vòng. `summaryTag` đứng đầu summary job (lệnh chạy thử); `critique`/`revise` thay được để test. */
export type RunLifeOutlineDoctorRoundsInput = {
  draft: LifeStoryBibleDraft;
  ai: TextProvider;
  recorder: CrewRecorder;
  ctx: CrewJobCtx;
  summaryTag?: string;
  critique?: typeof critiqueLifeOutline;
  revise?: typeof reviseLifeStoryBible;
};

type GradedOutline = { bible: LifeStoryBibleDraft; verdict: LifeOutlineVerdict };

/**
 * Chấm hồ sơ nháp tối đa LIFE_OUTLINE_ROUNDS lượt, mỗi lượt chấm là một job `outline-doctor`; dưới LIFE_DOCTOR_PASS_SCORE thì
 * Architect sửa bản vừa chấm theo nhận xét critical/major rồi chấm lại. Giữ bản điểm cao nhất (hoà thì bản sớm hơn).
 */
export async function runLifeOutlineDoctorRounds(o: RunLifeOutlineDoctorRoundsInput): Promise<LifeOutlineOutcome> {
  const critique = o.critique ?? critiqueLifeOutline;
  const revise = o.revise ?? reviseLifeStoryBible;
  const overrides = await loadCrewOverrides().catch((): CrewOverrides => ({}));
  const scoreHistory: number[] = [];
  let candidate = o.draft;
  let best: GradedOutline | null = null;
  const finish = (ending: LifeOutlineEnding): LifeOutlineOutcome => ({ bible: best?.bible ?? o.draft, score: best?.verdict.score ?? null, scoreHistory, ending });
  for (let round = 1; round <= LIFE_OUTLINE_ROUNDS; round++) {
    const job = await o.recorder.start("outline-doctor", o.ctx, round);
    let verdict: LifeOutlineVerdict;
    try {
      verdict = await critique(o.ai, { bible: candidate, routes: noChargeRoutes(crewRoutes("critic", overrides)) });
    } catch (error) {
      console.warn("⚠ Outline Doctor không chấm được dàn ý:", error instanceof Error ? error.message.slice(0, 200) : error);
      await job.fail(error);
      return finish("stopped");
    }
    scoreHistory.push(verdict.score);
    if (!best || verdict.score > best.verdict.score) best = { bible: candidate, verdict };
    await job.done({
      summary: `${o.summaryTag ? `${o.summaryTag} ` : ""}Dàn ý lượt ${round}: ${verdict.score}/100`,
      score: verdict.score,
      model: o.ai.lastModel,
      output: { ...verdict, scoreHistory: [...scoreHistory] },
    });
    if (verdict.score >= LIFE_DOCTOR_PASS_SCORE) return finish("passed");
    if (round === LIFE_OUTLINE_ROUNDS) return finish("round-limit");
    const revised = await reviseOutline({ o, revise, overrides, graded: { bible: candidate, verdict } });
    if (!revised) return finish("stopped");
    candidate = revised;
  }
  throw new Error("Outline rounds must settle within their grading limit");
}

type ReviseOutlineInput = {
  o: RunLifeOutlineDoctorRoundsInput;
  revise: typeof reviseLifeStoryBible;
  overrides: CrewOverrides;
  graded: GradedOutline;
};

/** Architect sửa bản vừa chấm; `null` khi không còn lỗi nào để sửa hoặc AI lỗi/hết quota (cảnh báo, không ném — nơi gọi giữ bản đã chấm). */
async function reviseOutline({ o, revise, overrides, graded }: ReviseOutlineInput): Promise<LifeStoryBibleDraft | null> {
  try {
    return await revise(o.ai, { bible: graded.bible, verdict: graded.verdict, routes: noChargeRoutes(crewRoutes("story-architect", overrides)) });
  } catch (error) {
    console.warn("⚠ Architect không sửa được dàn ý — giữ bản đã chấm:", error instanceof Error ? error.message.slice(0, 200) : error);
    return null;
  }
}
