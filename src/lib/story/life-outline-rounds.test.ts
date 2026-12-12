import { afterEach, describe, expect, it, vi } from "vitest";
import { QuotaExhaustedError } from "@/lib/ai/gemini";
import type { TextProvider } from "@/lib/ai/types";
import type { CrewRecorder } from "../../../pipeline/crew";
import { LIFE_DOCTOR_PASS_SCORE } from "./life-doctor";
import type { LifeStoryBibleDraft } from "./life-bible";
import { LIFE_OUTLINE_ROUNDS, runLifeOutlineDoctorRounds, type OutlineVerdict } from "./life-outline-rounds";

vi.mock("@/lib/crew/overrides", () => ({
  loadCrewOverrides: vi.fn(async () => ({})),
  crewRoutes: vi.fn((id: string) => [{ provider: "claude-cli", model: `route-of-${id}` }]),
}));

const ai = { name: "fake", lastModel: "m-giả", generateText: vi.fn(), generateJson: vi.fn() } as unknown as TextProvider;
const ctx = { chapterId: 10 };
const story = { title: "Tiêu đề", outline: "Dàn ý", number: 3 };
const bibleNamed = (name: string) => ({ name }) as unknown as LifeStoryBibleDraft;
const verdictOf = (score: number): OutlineVerdict => ({ score, breakdown: { plot: score }, findings: [], disqualifiers: [], reasons: [`điểm ${score}`] }) as unknown as OutlineVerdict;

function fakeRecorder() {
  const jobs: { role: string; attempt?: number; done: ReturnType<typeof vi.fn>; fail: ReturnType<typeof vi.fn> }[] = [];
  const recorder = {
    start: vi.fn(async (role: string, _ctx: unknown, attempt?: number) => {
      const handle = { done: vi.fn(async () => undefined), fail: vi.fn(async () => undefined) };
      jobs.push({ role, attempt, ...handle });
      return handle;
    }),
  } as unknown as CrewRecorder;
  return { recorder, jobs };
}

/** Chấm lần lượt theo `scores`; mỗi lần sửa trả hồ sơ mới tên "bản N". */
function scripted(scores: readonly (number | Error)[]) {
  let graded = 0;
  let revised = 0;
  const critique = vi.fn(async () => {
    const next = scores[Math.min(graded++, scores.length - 1)];
    if (next instanceof Error) throw next;
    return verdictOf(next);
  });
  const revise = vi.fn(async () => bibleNamed(`bản ${++revised + 1}`));
  return { critique, revise };
}

function run(scores: readonly (number | Error)[], over: Partial<Parameters<typeof runLifeOutlineDoctorRounds>[0]> = {}) {
  const { recorder, jobs } = fakeRecorder();
  const fns = scripted(scores);
  const draft = bibleNamed("bản 1");
  const outcome = runLifeOutlineDoctorRounds({ draft, story, ai, recorder, ctx, ...fns, ...over });
  return { outcome, jobs, draft, ...fns };
}

describe("runLifeOutlineDoctorRounds", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("[AC-1] đạt ngưỡng ngay lượt 1: không sửa, 1 job outline-doctor kèm điểm và lịch sử điểm", async () => {
    const { outcome, jobs, draft, revise } = run([LIFE_DOCTOR_PASS_SCORE]);

    const result = await outcome;

    expect(result).toMatchObject({ bible: draft, score: LIFE_DOCTOR_PASS_SCORE, scoreHistory: [LIFE_DOCTOR_PASS_SCORE], ending: "passed" });
    expect(revise).not.toHaveBeenCalled();
    expect(jobs.map((j) => [j.role, j.attempt])).toEqual([["outline-doctor", 1]]);
    const done = jobs[0].done.mock.calls[0][0] as { score: number; summary: string; output: { scoreHistory: number[]; breakdown: unknown } };
    expect(done.score).toBe(LIFE_DOCTOR_PASS_SCORE);
    expect(done.summary).toContain(`${LIFE_DOCTOR_PASS_SCORE}/100`);
    expect(done.output.scoreHistory).toEqual([LIFE_DOCTOR_PASS_SCORE]);
    expect(done.output.breakdown).toBeDefined();
  });

  it("[AC-2] dưới ngưỡng thì sửa rồi chấm lại; lượt 2 đạt thì trả bản đã sửa, job lượt 2 đánh attempt 2", async () => {
    const { outcome, jobs, revise, critique } = run([80, 96]);

    const result = await outcome;

    expect(result).toMatchObject({ bible: bibleNamed("bản 2"), score: 96, scoreHistory: [80, 96], ending: "passed" });
    expect(revise).toHaveBeenCalledTimes(1);
    expect(critique).toHaveBeenCalledTimes(2);
    expect(jobs.map((j) => j.attempt)).toEqual([1, 2]);
  });

  it("[AC-2, AC-3] hết 4 lượt chấm mà vẫn dưới ngưỡng: không ném, trả bản điểm cao nhất kèm điểm của nó", async () => {
    const { outcome, revise, critique } = run([70, 82, 72, 74]);

    const result = await outcome;

    expect(LIFE_OUTLINE_ROUNDS).toBe(4);
    expect(critique).toHaveBeenCalledTimes(4);
    expect(revise).toHaveBeenCalledTimes(3);
    expect(result).toMatchObject({ bible: bibleNamed("bản 2"), score: 82, scoreHistory: [70, 82, 72, 74], ending: "round-limit" });
  });

  it("[AC-2] điểm hoà thì giữ bản sớm hơn", async () => {
    const { outcome } = run([80, 80, 80, 80]);

    expect(await outcome).toMatchObject({ bible: bibleNamed("bản 1"), score: 80 });
  });

  it("[AC-2] mỗi lượt sửa nhận bản vừa chấm cùng đúng verdict của nó và tuyến story-architect", async () => {
    const { outcome, revise } = run([70, 75, 96]);

    await outcome;

    const [, firstRevision] = revise.mock.calls[0] as unknown as [unknown, { bible: unknown; verdict: { score: number }; routes: unknown }];
    expect(firstRevision).toMatchObject({ bible: bibleNamed("bản 1"), verdict: { score: 70 }, routes: [{ provider: "claude-cli", model: "route-of-story-architect" }] });
    const [, secondRevision] = revise.mock.calls[1] as unknown as [unknown, { bible: unknown; verdict: { score: number } }];
    expect(secondRevision).toMatchObject({ bible: bibleNamed("bản 2"), verdict: { score: 75 } });
  });

  it("[vòng 2] chấm bằng tuyến outline-doctor (mặc định = chuỗi critic) và truyền ngữ cảnh truyện cho cả chấm lẫn sửa", async () => {
    const { outcome, critique, revise } = run([70, 96]);

    await outcome;

    const [, request] = critique.mock.calls[0] as unknown as [unknown, { routes: unknown; story: unknown }];
    expect(request.routes).toEqual([{ provider: "claude-cli", model: "route-of-outline-doctor" }]);
    expect(request.story).toBe(story);
    expect((revise.mock.calls[0] as unknown as [unknown, { story: unknown }])[1].story).toBe(story);
  });

  it("[AC-3] lỗi chấm ở lượt 1: dùng bản nháp gốc, job failed, không ném", async () => {
    const { outcome, jobs, draft, revise } = run([new Error("JSON hỏng")]);

    const result = await outcome;

    expect(result).toMatchObject({ bible: draft, score: null, scoreHistory: [], ending: "error" });
    expect(jobs[0].fail).toHaveBeenCalledTimes(1);
    expect(jobs[0].done).not.toHaveBeenCalled();
    expect(revise).not.toHaveBeenCalled();
  });

  it("[vòng 2] hết quota khi chấm: dừng ngay, không chạy lượt sửa", async () => {
    const { outcome, revise } = run([70, new QuotaExhaustedError("hết lượt")]);

    await outcome;

    expect(revise).toHaveBeenCalledTimes(1);
  });

  it("[vòng 2] LIFE_OUTLINE_DOCTOR_ROUNDS=2 giới hạn còn 2 lượt chấm", async () => {
    vi.stubEnv("LIFE_OUTLINE_DOCTOR_ROUNDS", "2");
    const { outcome, critique } = run([70, 71, 72, 73]);

    expect(await outcome).toMatchObject({ scoreHistory: [70, 71], ending: "round-limit" });
    expect(critique).toHaveBeenCalledTimes(2);
  });

  it("[vòng 2] LIFE_OUTLINE_DOCTOR_ROUNDS=0 tắt Outline Doctor: không gọi AI, không ghi job, trả bản nháp", async () => {
    vi.stubEnv("LIFE_OUTLINE_DOCTOR_ROUNDS", "0");
    const { outcome, jobs, draft, critique } = run([96]);

    expect(await outcome).toEqual({ bible: draft, score: null, scoreHistory: [], ending: "disabled" });
    expect(critique).not.toHaveBeenCalled();
    expect(jobs).toHaveLength(0);
  });

  it("[vòng 2] LIFE_OUTLINE_DOCTOR_ROUNDS không hợp lệ hoặc lớn hơn 4 thì dùng mặc định 4", async () => {
    vi.stubEnv("LIFE_OUTLINE_DOCTOR_ROUNDS", "abc");
    expect((await run([70, 71, 72, 73]).outcome).scoreHistory).toHaveLength(4);
    vi.stubEnv("LIFE_OUTLINE_DOCTOR_ROUNDS", "9");
    expect((await run([70, 71, 72, 73, 74]).outcome).scoreHistory).toHaveLength(4);
  });

  it("[AC-3] hết quota ở lượt chấm 2: giữ bản đã chấm tốt nhất, không ném", async () => {
    const { outcome, jobs } = run([70, new QuotaExhaustedError("hết lượt")]);

    expect(await outcome).toMatchObject({ bible: bibleNamed("bản 1"), score: 70, scoreHistory: [70], ending: "error" });
    expect(jobs.map((j) => j.fail.mock.calls.length)).toEqual([0, 1]);
  });

  it("[AC-3] lỗi khi sửa dàn ý: dừng, giữ bản đã chấm, không chấm lại", async () => {
    const { outcome, critique } = run([70, 99], { revise: vi.fn(async () => { throw new QuotaExhaustedError("hết lượt"); }) });

    expect(await outcome).toMatchObject({ bible: bibleNamed("bản 1"), score: 70, scoreHistory: [70], ending: "error" });
    expect(critique).toHaveBeenCalledTimes(1);
  });

  it("[vòng 2] không còn lỗi nào để sửa (revise trả null): dừng với ending no-fixable-findings, giữ bản đã chấm", async () => {
    const { outcome, critique } = run([70, 99], { revise: vi.fn(async () => null) });

    expect(await outcome).toMatchObject({ bible: bibleNamed("bản 1"), score: 70, scoreHistory: [70], ending: "no-fixable-findings" });
    expect(critique).toHaveBeenCalledTimes(1);
  });

  it("[AC-5] summaryTag đứng đầu summary của job (lệnh chạy thử)", async () => {
    const { outcome, jobs } = run([96], { summaryTag: "[Chạy thử]" });

    await outcome;

    expect((jobs[0].done.mock.calls[0][0] as { summary: string }).summary.startsWith("[Chạy thử]")).toBe(true);
  });
});
