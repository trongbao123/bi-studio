// Vòng chấm + sửa DÀN Ý chuyện đời trước khi viết: Outline Doctor chấm hồ sơ nháp, dưới ngưỡng thì Architect sửa rồi chấm lại.
// Không bao giờ ném lỗi và không chặn viết — lỗi AI/hết quota/hết lượt đều trả bản tốt nhất đã có (hoặc bản nháp gốc).
import { noChargeRoutes } from "@/lib/ai/routing";
import type { TextProvider } from "@/lib/ai/types";
import { crewRoutes, loadCrewOverrides, type CrewOverrides } from "@/lib/crew/overrides";
import type { CrewJobCtx, CrewRecorder } from "../../../pipeline/crew";
import type { LifeArchitectInput, LifeStoryBibleDraft } from "./life-bible";
import { LIFE_DOCTOR_PASS_SCORE } from "./life-doctor";
import { critiqueLifeOutline, reviseLifeStoryBible, type LifeOutlineVerdict } from "./life-outline-doctor";

export type { LifeOutlineVerdict as OutlineVerdict };

/** Số lượt sửa dàn ý tối đa sau lượt chấm bản nháp. */
const LIFE_OUTLINE_MAX_REVISIONS = 3;
/** Số lượt chấm dàn ý tối đa (mặc định): bản nháp + mỗi bản sau một lượt sửa. */
export const LIFE_OUTLINE_ROUNDS = 1 + LIFE_OUTLINE_MAX_REVISIONS;
/** Biến môi trường chủ kênh dùng để giảm số lượt chấm dàn ý; 0 tắt hẳn Outline Doctor. */
const OUTLINE_ROUNDS_ENV = "LIFE_OUTLINE_DOCTOR_ROUNDS";

/**
 * Vì sao vòng dừng: `passed` đạt ngưỡng · `round-limit` hết lượt mà vẫn dưới ngưỡng · `error` lỗi AI/hết quota khi chấm hoặc sửa ·
 * `no-fixable-findings` dưới ngưỡng nhưng không có lỗi loại ngay hay nhận xét critical/major để sửa · `disabled` đã tắt bằng biến môi trường.
 */
export type LifeOutlineEnding = "passed" | "round-limit" | "error" | "no-fixable-findings" | "disabled";

/** Kết quả vòng: bản tốt nhất, điểm của đúng bản đó (null khi chưa chấm được lượt nào) và lịch sử điểm mọi lượt đã chấm. */
export type LifeOutlineOutcome = { bible: LifeStoryBibleDraft; score: number | null; scoreHistory: number[]; ending: LifeOutlineEnding };

/** Đầu vào vòng. `story`: bối cảnh truyện (tiêu đề, dàn ý, số truyện, avoid, bài học) cho cả chấm lẫn sửa. `summaryTag` đứng đầu summary job (lệnh chạy thử); `critique`/`revise` thay được để test. */
export type RunLifeOutlineDoctorRoundsInput = {
  draft: LifeStoryBibleDraft;
  story: LifeArchitectInput;
  ai: TextProvider;
  recorder: CrewRecorder;
  ctx: CrewJobCtx;
  summaryTag?: string;
  critique?: typeof critiqueLifeOutline;
  revise?: typeof reviseLifeStoryBible;
};

type GradedOutline = { bible: LifeStoryBibleDraft; verdict: LifeOutlineVerdict };

/** Số lượt chấm cho phép: biến môi trường là số nguyên 0..LIFE_OUTLINE_ROUNDS thì dùng, còn lại (trống, sai, lớn hơn trần) về mặc định. */
function resolveOutlineRounds(raw: string | undefined): number {
  const requested = Number(raw);
  if (raw === undefined || raw.trim() === "" || !Number.isInteger(requested)) return LIFE_OUTLINE_ROUNDS;
  if (requested < 0 || requested > LIFE_OUTLINE_ROUNDS) return LIFE_OUTLINE_ROUNDS;
  return requested;
}

/**
 * Chấm hồ sơ nháp tối đa LIFE_OUTLINE_ROUNDS lượt, mỗi lượt chấm là một job `outline-doctor`; dưới LIFE_DOCTOR_PASS_SCORE thì
 * Architect sửa bản vừa chấm theo nhận xét rồi chấm lại. Giữ bản điểm cao nhất (hoà thì bản sớm hơn).
 */
export async function runLifeOutlineDoctorRounds(o: RunLifeOutlineDoctorRoundsInput): Promise<LifeOutlineOutcome> {
  const maxRounds = resolveOutlineRounds(process.env[OUTLINE_ROUNDS_ENV]);
  const critique = o.critique ?? critiqueLifeOutline;
  const scoreHistory: number[] = [];
  let candidate = o.draft;
  let best: GradedOutline | null = null;
  const finish = (ending: LifeOutlineEnding): LifeOutlineOutcome => ({ bible: best?.bible ?? o.draft, score: best?.verdict.score ?? null, scoreHistory, ending });
  if (maxRounds === 0) return finish("disabled");
  const overrides = await loadCrewOverrides().catch((): CrewOverrides => ({}));
  for (let round = 1; round <= maxRounds; round++) {
    const job = await o.recorder.start("outline-doctor", o.ctx, round);
    let verdict: LifeOutlineVerdict;
    try {
      verdict = await critique(o.ai, { bible: candidate, story: o.story, routes: noChargeRoutes(crewRoutes("outline-doctor", overrides)) });
    } catch (error) {
      console.warn("⚠ Outline Doctor không chấm được dàn ý:", error instanceof Error ? error.message.slice(0, 200) : error);
      await job.fail(error);
      return finish("error");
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
    if (round === maxRounds) return finish("round-limit");
    const step = await reviseOutline({ o, overrides, graded: { bible: candidate, verdict } });
    if (step.kind !== "revised") return finish(step.kind);
    candidate = step.bible;
  }
  throw new Error("Outline rounds must settle within their grading limit");
}

type ReviseOutlineInput = { o: RunLifeOutlineDoctorRoundsInput; overrides: CrewOverrides; graded: GradedOutline };
type RevisionStep = { kind: "revised"; bible: LifeStoryBibleDraft } | { kind: "no-fixable-findings" } | { kind: "error" };

/** Architect sửa bản vừa chấm; lỗi AI/hết quota chỉ cảnh báo (không ném) — nơi gọi dừng và giữ bản đã chấm. */
async function reviseOutline({ o, overrides, graded }: ReviseOutlineInput): Promise<RevisionStep> {
  const revise = o.revise ?? reviseLifeStoryBible;
  try {
    const bible = await revise(o.ai, { bible: graded.bible, story: o.story, verdict: graded.verdict, routes: noChargeRoutes(crewRoutes("story-architect", overrides)) });
    return bible ? { kind: "revised", bible } : { kind: "no-fixable-findings" };
  } catch (error) {
    console.warn("⚠ Architect không sửa được dàn ý — giữ bản đã chấm:", error instanceof Error ? error.message.slice(0, 200) : error);
    return { kind: "error" };
  }
}
