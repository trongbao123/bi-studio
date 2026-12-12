import { describe, expect, it, vi } from "vitest";
import type { Ai } from "./editor";
import { lifeAvoidBlock } from "./life-anti-template";
import { LIFE_FORBIDDEN_TROPES } from "./life-direction";
import { lifeEnding } from "./life";
import { LIFE_DOCTOR_PASS_SCORE, LIFE_DOCTOR_RUBRIC, LIFE_DOCTOR_CRITICAL_SCORE_CAP, type LifeDoctorFinding } from "./life-doctor";
import { lifeStoryBibleSchema, type LifeStoryBibleDraft } from "./life-bible";
import { critiqueLifeOutline, lifeOutlineDoctorPrompt, lifeOutlineRevisionPrompt, reviseLifeStoryBible } from "./life-outline-doctor";

vi.mock("./life-reference", () => ({ getLifeReference: async () => ({ lesson: "Nhóm mẫu có 5/8 móc đối thoại." }) }));

const AVOID = { stories: [{ title: "cũ", objects: ["chiếc ví-XYZ"], opening: "Câu mở đã dùng." }] };
const STORY = { title: "Tiêu Đề Hứa Hẹn", outline: "Người kể: tôi — con dâu\n- Bà bị đuổi.", number: 3, avoid: AVOID };

const ROUTES = [{ provider: "codex-cli", model: "" }] as const;

function bibleOf(eventPrefix = "sự việc"): LifeStoryBibleDraft {
  const character = (name: string) => ({ name, role: "r", want: "w", need: "n", fear: "f", flaw: "flaw", past: "p", hidden: "h", moralLimit: "m", hardChoice: "c" });
  return {
    characters: [character("Bà Năm"), character("Lan")],
    relationships: [],
    timeline: [],
    facts: [],
    whoKnowsWhat: [],
    secrets: [],
    clues: [],
    twists: [1, 2, 3].map((n) => ({ twist: `t${n}`, setupAct: 1, revealAct: 4 })),
    acts: [1, 2, 3, 4, 5].map((act) => ({ act, goal: `mục tiêu hồi ${act}`, events: [`${eventPrefix} ${act}`] })),
    conflict: { agent: "a", action: "b", motive: "c", benefit: "d", weakness: "e", consequence: "f", response: "g" },
    climaxMechanism: "phan-khang",
    contentGroup: "gia-dinh",
  };
}

const finding = (severity: LifeDoctorFinding["severity"], problem: string): LifeDoctorFinding => ({ location: "hồi 2", problem, severity, fix: `sửa ${problem}` });

const FULL_BREAKDOWN = { plot: 20, escalation: 20, causality: 15, agency: 15, originality: 10, retention: 10, climax: 10 };

function aiReturning(response: unknown) {
  const generateJson = vi.fn(async () => response);
  return { ai: { generateJson, generateText: vi.fn(), lastModel: "m" } as unknown as Ai, generateJson };
}

describe("lifeOutlineDoctorPrompt", () => {
  it("[AC-1] dùng đúng 7 trục và trần của LIFE_DOCTOR_RUBRIC, nói rõ chấm KẾ HOẠCH không chấm văn phong, kèm hồ sơ", () => {
    const { system, prompt } = lifeOutlineDoctorPrompt({ bibleText: "HỒ SƠ-XYZ", story: STORY });

    for (const axis of LIFE_DOCTOR_RUBRIC) expect(prompt).toContain(`${axis.id} (tối đa ${axis.max})`);
    expect(`${system}\n${prompt}`).toContain("KẾ HOẠCH");
    expect(prompt).toContain("văn phong");
    expect(prompt).toContain("HỒ SƠ-XYZ");
  });

  it("[AC-1, vòng 2] Doctor thấy tiêu đề, dàn ý chủ kênh, kiểu kết và được yêu cầu chấm hồ sơ có giữ lời hứa tiêu đề", () => {
    const { prompt } = lifeOutlineDoctorPrompt({ bibleText: "HS", story: STORY });

    expect(prompt).toContain("Tiêu Đề Hứa Hẹn");
    expect(prompt).toContain("Bà bị đuổi.");
    expect(prompt).toContain(lifeEnding(STORY.number));
    expect(prompt).toContain("lời hứa của tiêu đề");
  });
});

describe("critiqueLifeOutline", () => {
  it("[AC-1] một lượt generateJson role outline-doctor theo routes truyền vào; điểm do code cộng, kẹp từng trục về trần, không tin điểm model", async () => {
    const { ai, generateJson } = aiReturning({
      score: 3,
      turnCount: 12,
      breakdown: { ...FULL_BREAKDOWN, plot: 25, retention: 6.4, climax: -3 },
      axisReasons: {},
      findings: [finding("major", "đối đầu lặp")],
      disqualifiers: [],
    });

    const verdict = await critiqueLifeOutline(ai, { bible: bibleOf(), story: STORY, routes: [...ROUTES] });

    expect(generateJson).toHaveBeenCalledTimes(1);
    const [request] = generateJson.mock.calls[0] as unknown as [{ role: string; routes: unknown; prompt: string }];
    expect(request.role).toBe("outline-doctor");
    expect(request.routes).toEqual(ROUTES);
    expect(request.prompt).toContain("sự việc 3");
    // 20 (plot kẹp từ 25) + 20 + 15 + 15 + 10 + 6 (retention 6.4 làm tròn) + 0 (climax kẹp từ -3)
    expect(verdict.score).toBe(86);
    expect(verdict.findings).toHaveLength(1);
    expect(verdict.reasons[0]).toContain("đối đầu lặp");
  });

  it("[AC-1] dính lỗi loại ngay thì điểm không vượt trần LIFE_DOCTOR_CRITICAL_SCORE_CAP", async () => {
    const { ai } = aiReturning({ turnCount: 12, breakdown: FULL_BREAKDOWN, axisReasons: {}, findings: [], disqualifiers: ["phu-thuoc-twist-cuoi"] });

    const verdict = await critiqueLifeOutline(ai, { bible: bibleOf(), story: STORY, routes: [...ROUTES] });

    expect(verdict.score).toBe(LIFE_DOCTOR_CRITICAL_SCORE_CAP);
    expect(verdict.score).toBeLessThan(LIFE_DOCTOR_PASS_SCORE);
  });
});

describe("reviseLifeStoryBible", () => {
  const verdict = { disqualifiers: [] as string[], findings: [finding("critical", "cao trào do người khác tạo ra"), finding("major", "hồi 3 không đổi tình thế"), finding("minor", "tên nhân vật hơi lạ")] };

  it("[AC-2] prompt chứa finding critical/major, không chứa minor, kèm hồ sơ hiện tại", () => {
    const { prompt } = lifeOutlineRevisionPrompt({ bible: bibleOf("sự-việc-gốc"), story: STORY, verdict });

    expect(prompt).toContain("cao trào do người khác tạo ra");
    expect(prompt).toContain("hồi 3 không đổi tình thế");
    expect(prompt).not.toContain("tên nhân vật hơi lạ");
    expect(prompt).toContain("sự-việc-gốc");
  });

  it("[AC-2] gọi generateJson role story-architect với lifeStoryBibleSchema và routes truyền vào, trả đúng hồ sơ AI trả", async () => {
    const revised = bibleOf("sự việc sửa");
    const { ai, generateJson } = aiReturning(revised);

    const result = await reviseLifeStoryBible(ai, { bible: bibleOf(), story: STORY, verdict, routes: [...ROUTES] });

    expect(result).toBe(revised);
    const [request] = generateJson.mock.calls[0] as unknown as [{ role: string; routes: unknown; schema: unknown }];
    expect(request.role).toBe("story-architect");
    expect(request.routes).toEqual(ROUTES);
    expect(request.schema).toBe(lifeStoryBibleSchema);
  });

  it("[AC-2] không có finding critical/major thì không gọi AI và trả null", async () => {
    const { ai, generateJson } = aiReturning(bibleOf());

    const result = await reviseLifeStoryBible(ai, { bible: bibleOf(), story: STORY, verdict: { disqualifiers: [], findings: [finding("minor", "lặp từ")] }, routes: [...ROUTES] });

    expect(result).toBeNull();
    expect(generateJson).not.toHaveBeenCalled();
  });

  it("[vòng 2] prompt sửa có đủ ngữ cảnh dựng hồ sơ: tiêu đề, dàn ý, kiểu kết, người kể, avoid, mô-típ cấm thật, và giữ hướng đã chọn", () => {
    const { prompt } = lifeOutlineRevisionPrompt({ bible: bibleOf(), story: STORY, verdict });

    expect(prompt).toContain("Tiêu Đề Hứa Hẹn");
    expect(prompt).toContain("Bà bị đuổi.");
    expect(prompt).toContain(lifeEnding(STORY.number));
    expect(prompt).toContain("NGƯỜI KỂ (chốt ở dàn ý");
    expect(prompt).toContain(lifeAvoidBlock(AVOID));
    for (const trope of LIFE_FORBIDDEN_TROPES) expect(prompt).toContain(trope.id);
    expect(prompt).toContain("GIỮ NGUYÊN hướng đã chọn");
  });

  it("[vòng 2] dính lỗi loại ngay mà không có finding critical: lỗi loại ngay thành việc phải sửa, vẫn gọi AI sửa", async () => {
    const revised = bibleOf("sửa");
    const { ai, generateJson } = aiReturning(revised);
    const disqualified = { disqualifiers: ["phu-thuoc-twist-cuoi"], findings: [finding("minor", "lặp từ")] };

    expect(await reviseLifeStoryBible(ai, { bible: bibleOf(), story: STORY, verdict: disqualified, routes: [...ROUTES] })).toBe(revised);
    const [request] = generateJson.mock.calls[0] as unknown as [{ prompt: string }];
    expect(request.prompt).toContain("cả truyện phụ thuộc một twist cuối");
  });

  it("[vòng 2] hồ sơ dài hơn 12000 ký tự vẫn được Doctor thấy đủ (không cắt)", async () => {
    const long = { ...bibleOf(), facts: Array.from({ length: 20 }, (_, i) => `sự thật ${i} ${"x".repeat(290)}`), timeline: [{ when: "CUỐI-CÙNG", event: "mốc cuối hồ sơ" }] };
    const { ai, generateJson } = aiReturning({ turnCount: 12, breakdown: FULL_BREAKDOWN, axisReasons: {}, findings: [], disqualifiers: [] });

    await critiqueLifeOutline(ai, { bible: long, story: STORY, routes: [...ROUTES] });

    expect((generateJson.mock.calls[0] as unknown as [{ prompt: string }])[0].prompt).toContain("mốc cuối hồ sơ");
  });
});

