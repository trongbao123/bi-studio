import { describe, expect, it, vi } from "vitest";
import { QuotaExhaustedError } from "@/lib/ai/gemini";
import type { CrewRecorder } from "../../../pipeline/crew";
import { CRITIC_PASS_SCORE, MAX_CRITIC_ROUNDS, type Ai, type ScriptCritiqueFn } from "./editor";
import { LIFE_DOCTOR_PASS_SCORE, LIFE_DOCTOR_ROUNDS } from "./life-doctor";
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

const REVISION = (n: number) => ({ paragraphs: [{ para: 1, text: `Đoạn 1 bản sửa ${n}.` }] });

const lifePolicy = { passScore: LIFE_DOCTOR_PASS_SCORE, blockScore: LIFE_DOCTOR_PASS_SCORE, rounds: LIFE_DOCTOR_ROUNDS, reviewer: DOCTOR_REVIEWER } as const;
const historyPolicy = { passScore: CRITIC_PASS_SCORE, blockScore: CRITIC_PASS_SCORE, rounds: MAX_CRITIC_ROUNDS, reviewer: CRITIC_REVIEWER } as const;

function lifeRun(ai: Ai, critique: ScriptCritiqueFn, over: Partial<ScriptCriticRoundInput> = {}) {
  const { recorder, jobs } = fakeRecorder();
  const outcome = runScriptCriticRounds({ ai, recorder, ctx: { chapterId: 1 }, channel: "chuyen-doi", rules: [], content: SCRIPT, critique, ...lifePolicy, ...over });
  return { outcome, jobs };
}

describe("resolveRoundVerdict", () => {
  const base = { ...historyPolicy, round: MAX_CRITIC_ROUNDS, changed: true };

  it("duyệt ở ngưỡng và giữ bản dưới ngưỡng sau lượt cuối", () => {
    expect(resolveRoundVerdict({ ...base, score: CRITIC_PASS_SCORE })).toMatchObject({ settled: true, gate: null });
    expect(resolveRoundVerdict({ ...base, score: CRITIC_PASS_SCORE - 1 })).toMatchObject({ settled: true, gate: { status: "blocked" } });
  });

  it("chấm lại khi còn lượt và có sửa, giữ khi văn bản không đổi", () => {
    expect(resolveRoundVerdict({ ...base, round: 1, score: 50 })).toEqual({ settled: false });
    expect(resolveRoundVerdict({ ...base, round: 1, score: 50, changed: false })).toMatchObject({ settled: true, gate: { status: "blocked" } });
  });
});

describe("runScriptCriticRounds — Doctor rewrites the weakest act", () => {
  function doctor(scores: readonly number[]) {
    let index = 0;
    return vi.fn(async (_ai: Ai, _input: { text: string }) => {
      void _ai;
      void _input;
      return { score: scores[Math.min(index++, scores.length - 1)], issues: [issue()], weakestAct: { act: 2, startPara: 1, endPara: 1 }, findings: [{ location: "hồi 2", problem: "thiếu đối đầu", severity: "major" as const, fix: "nhân vật tự lựa chọn" }], reasons: ["xung đột yếu"] };
    });
  }
  function writer(responses: ReadonlyArray<string | Error>, wholeScriptEdits: unknown = { paragraphs: [] }) {
    let index = 0;
    const generateJson = vi.fn(async (_request: unknown) => {
      void _request;
      if (wholeScriptEdits instanceof Error) throw wholeScriptEdits;
      return wholeScriptEdits;
    });
    const generateText = vi.fn(async (_request: unknown) => {
      void _request;
      const response = responses[index++];
      if (response instanceof Error) throw response;
      return response;
    });
    return { ai: { generateText, generateJson, lastModel: "writer-model" } as unknown as Ai, generateText, generateJson };
  }
  it("72 → 96: rewrites only act 2 using Writer and grades the assembled script", async () => {
    const { ai, generateText } = writer(["Hồi hai mới."]);
    const critique = doctor([72, 96]);
    const { outcome, jobs } = lifeRun(ai, critique);
    const result = await outcome;
    expect(result).toEqual({ text: "Đoạn 0 kể chuyện.\n\nHồi hai mới.\n\nĐoạn 2 kể chuyện.", gate: null, warning: null });
    expect(critique.mock.calls[1][1].text).toBe(result.text);
    expect(generateText).toHaveBeenCalledTimes(1);
    expect(generateText.mock.calls[0][0]).toMatchObject({ role: "writer", routes: [{ provider: "codex-cli", model: "writer" }], prompt: expect.stringContaining("thiếu đối đầu") });
    expect(jobs.filter(job => job.role === "critic").at(-1)?.done).toHaveBeenCalledWith(expect.objectContaining({ score: 96, output: expect.objectContaining({ scoreHistory: [72, 96] }) }));
  });
  it("72 → 75 → 76 → 78: exactly three rewrites then holds the best graded draft for owner review", async () => {
    const { ai, generateText } = writer(["Bản 75.", "Bản 76.", "Bản 78."]);
    const result = await lifeRun(ai, doctor([72, 75, 76, 78])).outcome;
    expect(LIFE_DOCTOR_ROUNDS).toBe(4);
    expect(generateText).toHaveBeenCalledTimes(3);
    expect(result.text).toContain("Bản 78.");
    expect(result.gate).toMatchObject({ status: "blocked", reason: expect.stringContaining("72 → 75 → 76 → 78") });
  });
  it("sửa toàn truyện theo mọi lỗi major (Architect trước, Writer dự phòng) rồi chấm lại, không viết lại hồi", async () => {
    const edits = { paragraphs: [{ para: 0, text: "Đoạn 0 sửa mốc ngày." }, { para: 2, text: "Đoạn 2 sửa mốc ngày." }] };
    const { ai, generateText, generateJson } = writer([], edits);
    const critique = doctor([72, 96]);
    const result = await lifeRun(ai, critique).outcome;
    expect(result).toEqual({ text: "Đoạn 0 sửa mốc ngày.\n\nĐoạn 1 kể chuyện.\n\nĐoạn 2 sửa mốc ngày.", gate: null, warning: null });
    expect(critique.mock.calls[1][1].text).toBe(result.text);
    expect(generateText).not.toHaveBeenCalled();
    expect(generateJson.mock.calls[0][0]).toMatchObject({
      role: "writer",
      routes: [{ provider: "codex-cli", model: "story-architect" }, { provider: "codex-cli", model: "writer" }],
      prompt: expect.stringContaining("thiếu đối đầu"),
    });
  });
  it("lỗi AI không phải quota khi sửa toàn truyện thì lùi về viết lại hồi yếu nhất", async () => {
    const { ai, generateText } = writer(["Hồi hai mới."], new Error("JSON sai schema"));
    const result = await lifeRun(ai, doctor([72, 96])).outcome;
    expect(result.text).toBe("Đoạn 0 kể chuyện.\n\nHồi hai mới.\n\nĐoạn 2 kể chuyện.");
    expect(generateText).toHaveBeenCalledTimes(1);
  });
  it("tác giả không trả đoạn hợp lệ trên bản ngăn đoạn bằng 3 dòng trống thì vẫn lùi về viết lại hồi", async () => {
    const { ai, generateText } = writer(["Hồi hai mới."], { paragraphs: [{ para: 99, text: "ngoài biên" }] });
    await lifeRun(ai, doctor([72, 96]), { content: "Đoạn 0.\n\n\nĐoạn 1.\n\n\nĐoạn 2." }).outcome;
    expect(generateText).toHaveBeenCalledTimes(1);
  });
  it("Writer hết quota khi sửa toàn truyện thì giữ bản đã chấm, không viết lại hồi", async () => {
    const { ai, generateText } = writer([], new QuotaExhaustedError("quota"));
    const result = await lifeRun(ai, doctor([72])).outcome;
    expect(result.text).toBe(SCRIPT);
    expect(result.gate).toEqual({ status: "blocked", reason: expect.stringContaining("lịch sử điểm: 72") });
    expect(result.gate?.reason).toContain("hết quota");
    expect(generateText).not.toHaveBeenCalled();
  });
  it("keeps the highest scored draft and its matching verdict if a rewrite regresses", async () => {
    const { ai } = writer(["Bản 75.", "Bản 70.", "Bản 71."]);
    const { outcome, jobs } = lifeRun(ai, doctor([72, 75, 70, 71]));
    const result = await outcome;
    expect(result.text).toContain("Bản 75.");
    expect(result.gate).toMatchObject({ status: "blocked", reason: expect.stringContaining("75/100") });
    expect(jobs.filter(job => job.role === "critic").at(-1)?.done).toHaveBeenCalledWith(expect.objectContaining({ score: 75, output: expect.objectContaining({ score: 75, scoreHistory: [72, 75, 70, 71] }) }));
  });
  it("quota after rewriting preserves the last graded draft for owner review", async () => {
    const { ai } = writer(["Bản chưa chấm."]);
    const critique = doctor([72]);
    critique.mockImplementationOnce(async () => ({ score: 72, issues: [issue()], weakestAct: { act: 2, startPara: 1, endPara: 1 }, findings: [], reasons: [] }));
    critique.mockRejectedValueOnce(new QuotaExhaustedError("quota"));
    const { outcome, jobs } = lifeRun(ai, critique);
    expect(await outcome).toEqual({ text: SCRIPT, gate: { status: "blocked", reason: expect.stringContaining("72/100") }, warning: null });
    expect(jobs.filter(job => job.role === "critic")[0].done).toHaveBeenCalledWith(expect.objectContaining({ score: 72, output: expect.objectContaining({ scoreHistory: [72] }) }));
  });
  it("quota before any grade keeps pending without a score or rewrite", async () => {
    const { ai, generateText } = writer([]);
    const critique: ScriptCritiqueFn = async () => { throw new QuotaExhaustedError("quota"); };
    expect(await lifeRun(ai, critique).outcome).toEqual({ text: SCRIPT, gate: { status: "pending", reason: null }, warning: null });
    expect(generateText).not.toHaveBeenCalled();
  });
  it("Writer quota holds the original graded draft and records score history", async () => {
    const { ai } = writer([new QuotaExhaustedError("quota")]);
    const result = await lifeRun(ai, doctor([72])).outcome;
    expect(result.text).toBe(SCRIPT);
    expect(result.gate).toEqual({ status: "blocked", reason: expect.stringContaining("lịch sử điểm: 72") });
  });
  it("a passing script is kept unchanged without an ungraded edit", async () => {
    const { ai, generateText } = writer([]);
    expect((await lifeRun(ai, doctor([96])).outcome).text).toBe(SCRIPT);
    expect(generateText).not.toHaveBeenCalled();
  });
  it("invalid original paragraph bounds hold the graded draft without calling Writer", async () => {
    const { ai, generateText } = writer([]);
    const critique: ScriptCritiqueFn = async () => ({ score: 72, issues: [], ...{ weakestAct: { act: 2, startPara: 9, endPara: 20 } } });
    const result = await lifeRun(ai, critique).outcome;
    expect(result.text).toBe(SCRIPT);
    expect(result.gate?.status).toBe("blocked");
    expect(generateText).not.toHaveBeenCalled();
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

  it("chuyện đời: Script Doctor ngưỡng 95, 4 lượt chấm; người chấm tiêm vào mang theo hồ sơ khi có, bỏ khi không", async () => {
    const generateJson = vi.fn(async () => ({ breakdown: { plot: 20, escalation: 20, causality: 15, agency: 15, originality: 10, retention: 10, climax: 10 }, findings: [], disqualifiers: [], bibleConflicts: [], issues: [] }));
    const ai = { generateJson, generateText: vi.fn() } as unknown as Ai;
    const settings = lifeDoctorSettings(null);
    expect(settings).toMatchObject({ passScore: 95, blockScore: 95, rounds: 4, reviewer: DOCTOR_REVIEWER });
    await settings.critique!(ai, { text: SCRIPT, routes: [] });
    expect((generateJson.mock.calls[0] as unknown as [{ prompt: string }])[0].prompt).not.toContain("HỒ SƠ TRUYỆN");
    const bible = { characters: [], relationships: [], timeline: [], facts: ["SỰ-THẬT-X"], whoKnowsWhat: [], secrets: [], clues: [], twists: [], acts: [], sourceKey: "k" };
    await lifeDoctorSettings(bible).critique!(ai, { text: SCRIPT, routes: [] });
    expect((generateJson.mock.calls[1] as unknown as [{ prompt: string }])[0].prompt).toContain("SỰ-THẬT-X");
  });
});
