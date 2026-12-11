import { describe, expect, it, vi } from "vitest";
import { QuotaExhaustedError } from "@/lib/ai/gemini";
import type { CrewRecorder } from "../../../pipeline/crew";
import { CRITIC_PASS_SCORE, MAX_CRITIC_ROUNDS, type Ai, type ScriptCritiqueFn } from "./editor";
import { LIFE_DOCTOR_BLOCK_SCORE, LIFE_DOCTOR_PASS_SCORE, LIFE_DOCTOR_ROUNDS } from "./life-doctor";
import { CRITIC_REVIEWER, DOCTOR_REVIEWER, historyCriticSettings, lifeDoctorSettings, resolveRoundVerdict, runScriptCriticRounds, type ScriptCriticRoundInput } from "./script-critic";

vi.mock("./life-reference", () => ({ getLifeReference: async () => null }));

vi.mock("@/lib/crew/overrides", () => ({
  loadCrewOverrides: vi.fn(async () => ({})),
  crewRoutes: vi.fn((id: string) => [{ provider: "codex-cli", model: id }]),
}));

const SCRIPT = "Đoạn 0 kể chuyện.\n\nĐoạn 1 kể chuyện.\n\nĐoạn 2 kể chuyện.";
const issue = (para = 1) => ({ para, kind: "emotion" as const, note: "nhạt" });

function fakeRecorder() {
  const jobs: { role: string; done: ReturnType<typeof vi.fn>; fail: ReturnType<typeof vi.fn>; returned: ReturnType<typeof vi.fn> }[] = [];
  const recorder = {
    start: vi.fn(async (role: string) => {
      const handle = { done: vi.fn(async () => undefined), fail: vi.fn(async () => undefined), returned: vi.fn(async () => undefined), skip: vi.fn(async () => undefined) };
      jobs.push({ role, ...handle });
      return handle;
    }),
  } as unknown as CrewRecorder;
  return { recorder, jobs };
}

/** AI giả: trả lần lượt từng phản hồi cho mỗi lượt generateJson (Critic mặc định chấm rồi Script Editor sửa). */
function queueAi(responses: ReadonlyArray<unknown | Error>) {
  let i = 0;
  const generateJson = vi.fn(async () => {
    const r = responses[Math.min(i++, responses.length - 1)];
    if (r instanceof Error) throw r;
    return r;
  });
  return { ai: { generateJson, generateText: vi.fn(), lastModel: "m" } as unknown as Ai, generateJson };
}

/** Người chấm tiêm vào: lần lượt trả từng điểm kèm góp ý để Script Editor luôn có việc sửa. */
function scoredCritique(scores: readonly number[], issues = [issue()]): ScriptCritiqueFn {
  let i = 0;
  return async () => ({ score: scores[Math.min(i++, scores.length - 1)], issues });
}

const REVISION = (n: number) => ({ paragraphs: [{ para: 1, text: `Đoạn 1 bản sửa ${n}.` }] });

const lifePolicy = { passScore: LIFE_DOCTOR_PASS_SCORE, blockScore: LIFE_DOCTOR_BLOCK_SCORE, rounds: LIFE_DOCTOR_ROUNDS, reviewer: DOCTOR_REVIEWER } as const;
const historyPolicy = { passScore: CRITIC_PASS_SCORE, blockScore: CRITIC_PASS_SCORE, rounds: MAX_CRITIC_ROUNDS, reviewer: CRITIC_REVIEWER } as const;

function lifeRun(ai: Ai, critique: ScriptCritiqueFn, over: Partial<ScriptCriticRoundInput> = {}) {
  const { recorder, jobs } = fakeRecorder();
  const outcome = runScriptCriticRounds({ ai, recorder, ctx: { chapterId: 1 }, channel: "chuyen-doi", rules: [], content: SCRIPT, critique, ...lifePolicy, ...over });
  return { outcome, jobs };
}

describe("resolveRoundVerdict — ngưỡng 80/70 chuyện đời (case 6)", () => {
  const base = { ...lifePolicy, round: LIFE_DOCTOR_ROUNDS, changed: true };

  it("80 qua; 79 và 70 qua kèm cảnh báo; 69 bị chặn — ở lượt chấm cuối", () => {
    expect(resolveRoundVerdict({ ...base, score: 80 })).toEqual({ settled: true, gate: null, warning: null });
    expect(resolveRoundVerdict({ ...base, score: 79 })).toEqual({ settled: true, gate: null, warning: "Script Doctor chấm 79/100 — dưới 80, đã cho qua" });
    expect(resolveRoundVerdict({ ...base, score: 70 })).toEqual({ settled: true, gate: null, warning: "Script Doctor chấm 70/100 — dưới 80, đã cho qua" });
    expect(resolveRoundVerdict({ ...base, score: 69 })).toEqual({ settled: true, gate: { status: "blocked", reason: "Script Doctor chấm 69/100 (dưới 70) sau 3 lượt chấm" }, warning: null });
  });

  it("dưới 80 mà còn lượt và văn bản vừa đổi → chưa chốt, chấm lại", () => {
    expect(resolveRoundVerdict({ ...base, round: 1, score: 50 })).toEqual({ settled: false });
  });

  it("Script Editor không đổi chữ: <70 chặn ngay, 70–79 cho qua kèm cảnh báo", () => {
    expect(resolveRoundVerdict({ ...base, round: 1, changed: false, score: 69 })).toMatchObject({ settled: true, gate: { status: "blocked" } });
    expect(resolveRoundVerdict({ ...base, round: 1, changed: false, score: 75 })).toMatchObject({ settled: true, gate: null, warning: expect.stringContaining("75/100") });
  });
});

describe("runScriptCriticRounds — Script Doctor chuyện đời (AC-7, AC-8, AC-9)", () => {
  it("[case 29] 75 → 78 → 82: lượt 3 vẫn được chấm và qua; 2 bản sửa đều được chấm lại", async () => {
    const { ai, generateJson } = queueAi([REVISION(1), REVISION(2), REVISION(3)]);
    const { outcome, jobs } = lifeRun(ai, scoredCritique([75, 78, 82]));
    const result = await outcome;
    expect(result.gate).toBeNull();
    expect(result.warning).toBeNull();
    expect(jobs.filter((j) => j.role === "critic")).toHaveLength(3);
    expect(generateJson).toHaveBeenCalledTimes(3);
  });

  it("78 → vòng 2 chấm bản sửa 82 → qua, dừng (không vòng 3)", async () => {
    const { ai } = queueAi([REVISION(1), REVISION(2)]);
    const { outcome, jobs } = lifeRun(ai, scoredCritique([78, 82]));
    const result = await outcome;
    expect(result.gate).toBeNull();
    expect(jobs.filter((j) => j.role === "critic")).toHaveLength(2);
    expect(result.text).toContain("bản sửa 2");
  });

  it("[AC-9] điểm 85 nhưng còn góp ý (câu sáo) → vẫn gửi Script Editor sửa, qua cổng", async () => {
    const { ai, generateJson } = queueAi([REVISION(1)]);
    const result = await lifeRun(ai, scoredCritique([85])).outcome;
    expect(generateJson).toHaveBeenCalledTimes(1);
    expect(result.text).toContain("bản sửa 1");
    expect(result.gate).toBeNull();
    expect(result.warning).toBeNull();
  });

  it("[AC-8] cuối cùng 79 → gate null + warning, không chặn", async () => {
    const { ai } = queueAi([REVISION(1), REVISION(2), REVISION(3)]);
    const result = await lifeRun(ai, scoredCritique([60, 70, 79])).outcome;
    expect(result.gate).toBeNull();
    expect(result.warning).toBe("Script Doctor chấm 79/100 — dưới 80, đã cho qua");
  });

  it("[AC-8] cuối cùng 69 → blocked, lý do ghi số lượt chấm", async () => {
    const { ai } = queueAi([REVISION(1), REVISION(2), REVISION(3)]);
    const result = await lifeRun(ai, scoredCritique([60, 65, 69])).outcome;
    expect(result.gate).toEqual({ status: "blocked", reason: "Script Doctor chấm 69/100 (dưới 70) sau 3 lượt chấm" });
  });

  it("[AC-8] <70 và Script Editor không đổi chữ → blocked ngay lượt 1, không chấm thêm", async () => {
    const { ai } = queueAi([{ paragraphs: [] }]);
    const { outcome, jobs } = lifeRun(ai, scoredCritique([55]));
    const result = await outcome;
    expect(result.gate).toMatchObject({ status: "blocked", reason: expect.stringContaining("sau 1 lượt chấm") });
    expect(jobs.filter((j) => j.role === "critic")).toHaveLength(1);
  });

  it("[case 17] hết quota giữa vòng → pending, không blocked", async () => {
    const { ai } = queueAi([new QuotaExhaustedError("hết lượt")]);
    const critique: ScriptCritiqueFn = async () => {
      throw new QuotaExhaustedError("hết lượt");
    };
    const { outcome, jobs } = lifeRun(ai, critique);
    const result = await outcome;
    expect(result.gate).toEqual({ status: "pending", reason: null });
    expect(jobs.every((j) => j.fail.mock.calls.length === 1)).toBe(true);
  });

  it("[case 18] người chấm lỗi khác (JSON hỏng) → blocked kèm cảnh báo, critic job failed", async () => {
    const { ai } = queueAi([]);
    const critique: ScriptCritiqueFn = async () => {
      throw new Error("JSON hỏng");
    };
    const { outcome, jobs } = lifeRun(ai, critique);
    const result = await outcome;
    expect(result.gate).toMatchObject({ status: "blocked", reason: expect.stringContaining("JSON hỏng") });
    expect(jobs.find((j) => j.role === "critic")?.fail).toHaveBeenCalledTimes(1);
  });

  it("job critic ghi toàn bộ output người chấm trả (bảng điểm, lý do) và điểm", async () => {
    const { ai } = queueAi([REVISION(1)]);
    const critique: ScriptCritiqueFn = async () => ({ score: 90, issues: [issue()], ...{ breakdown: { plot: 18 }, reasons: ["lý do"] } });
    const { outcome, jobs } = lifeRun(ai, critique);
    await outcome;
    const criticJob = jobs.find((j) => j.role === "critic")!;
    const doneArg = criticJob.done.mock.calls[0][0] as { score: number; output: Record<string, unknown> };
    expect(doneArg.score).toBe(90);
    expect(doneArg.output).toMatchObject({ breakdown: { plot: 18 }, reasons: ["lý do"] });
  });
});

describe("runScriptCriticRounds — lịch sử giữ nguyên (AC-10, case 21)", () => {
  function historyRun(ai: Ai) {
    const { recorder, jobs } = fakeRecorder();
    const outcome = runScriptCriticRounds({ ai, recorder, ctx: { chapterId: 1 }, channel: "lich-su", rules: ["luật"], content: SCRIPT, ...historyPolicy });
    return { outcome, jobs };
  }

  it("Critic mặc định đạt 75 ngay vòng 1 → qua", async () => {
    const { ai } = queueAi([{ score: 75, issues: [] }]);
    const result = await historyRun(ai).outcome;
    expect(result).toEqual({ text: SCRIPT, gate: null, warning: null });
  });

  it("dưới 75 sau 2 vòng → blocked với câu lý do nguyên văn cũ, không có vùng cho qua", async () => {
    const { ai } = queueAi([{ score: 74, issues: [issue()] }, REVISION(1), { score: 74, issues: [issue()] }, REVISION(2)]);
    const result = await historyRun(ai).outcome;
    expect(result.gate).toEqual({ status: "blocked", reason: "Critic chấm 74/100 (dưới 75) sau 2 vòng sửa" });
    expect(result.warning).toBeNull();
  });

  it("Critic lỗi không chấm được: critic job fail với thông điệp cũ khi không có cảnh báo", async () => {
    const { ai } = queueAi([new Error("hỏng")]);
    const { outcome, jobs } = historyRun(ai);
    const result = await outcome;
    expect(result.gate).toMatchObject({ status: "blocked" });
    expect(jobs.find((j) => j.role === "critic")?.fail).toHaveBeenCalledTimes(1);
  });
});

describe("cấu hình vòng chấm theo thể loại", () => {
  it("lịch sử: ngưỡng 75, không có vùng cho qua, 2 vòng, Critic mặc định (không tiêm người chấm), kèm hồ sơ tư liệu", () => {
    const settings = historyCriticSettings({ rules: ["luật"], dossierText: "tư liệu" });
    expect(settings).toMatchObject({ rules: ["luật"], dossierText: "tư liệu", passScore: 75, blockScore: 75, rounds: 2, reviewer: CRITIC_REVIEWER });
    expect(settings.critique).toBeUndefined();
  });

  it("chuyện đời: Script Doctor ngưỡng 80/70, 3 lượt chấm; người chấm tiêm vào mang theo hồ sơ khi có, bỏ khi không", async () => {
    const generateJson = vi.fn(async () => ({ breakdown: { plot: 20, escalation: 20, causality: 15, agency: 15, originality: 10, retention: 10, climax: 10 }, findings: [], disqualifiers: [], bibleConflicts: [], issues: [] }));
    const ai = { generateJson, generateText: vi.fn() } as unknown as Ai;
    const settings = lifeDoctorSettings(null);
    expect(settings).toMatchObject({ passScore: 80, blockScore: 70, rounds: 3, reviewer: DOCTOR_REVIEWER });
    await settings.critique!(ai, { text: SCRIPT, routes: [] });
    expect((generateJson.mock.calls[0] as unknown as [{ prompt: string }])[0].prompt).not.toContain("HỒ SƠ TRUYỆN");
    const bible = { characters: [], relationships: [], timeline: [], facts: ["SỰ-THẬT-X"], whoKnowsWhat: [], secrets: [], clues: [], twists: [], acts: [], sourceKey: "k" };
    await lifeDoctorSettings(bible).critique!(ai, { text: SCRIPT, routes: [] });
    expect((generateJson.mock.calls[1] as unknown as [{ prompt: string }])[0].prompt).toContain("SỰ-THẬT-X");
  });
});
