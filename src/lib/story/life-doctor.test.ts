import { describe, expect, it, vi } from "vitest";
import type { Route } from "@/lib/ai/routing";
import type { Ai } from "./editor";
import { LIFE_SCRIPT_RULES } from "./life";
import { LIFE_FORBIDDEN_TROPES } from "./life-bible";
import { critiqueLifeScript, LIFE_DOCTOR_RUBRIC, lifeDoctorLintIssues, lifeDoctorPrompt, lifeDoctorSchema, lifeDoctorScore, type LifeDoctorBreakdown } from "./life-doctor";

const FULL: LifeDoctorBreakdown = { plot: 20, character: 15, causality: 15, retention: 15, emotion: 15, originality: 10, dialogue: 5, ending: 5 };
const SEVENTY_TWO: LifeDoctorBreakdown = { plot: 14, character: 11, causality: 11, retention: 11, emotion: 11, originality: 7, dialogue: 3, ending: 4 };

describe("rubric 8 trục", () => {
  it("tổng trần đúng 100 theo 20/15/15/15/15/10/5/5 và khớp khoá breakdown của schema", () => {
    expect(LIFE_DOCTOR_RUBRIC.map((axis) => axis.max)).toEqual([20, 15, 15, 15, 15, 10, 5, 5]);
    expect(LIFE_DOCTOR_RUBRIC.reduce((sum, axis) => sum + axis.max, 0)).toBe(100);
    expect(Object.keys(lifeDoctorSchema.shape.breakdown.shape).sort()).toEqual(LIFE_DOCTOR_RUBRIC.map((axis) => axis.id).sort());
  });
});

describe("lifeDoctorScore (case 7, 8)", () => {
  it("cộng các trục", () => {
    expect(lifeDoctorScore(FULL)).toBe(100);
    expect(lifeDoctorScore(SEVENTY_TWO)).toBe(72);
  });

  it("kẹp trục vượt trần và trục âm vào [0, trần]; tổng không quá 100", () => {
    expect(lifeDoctorScore({ ...FULL, plot: 25 })).toBe(100);
    expect(lifeDoctorScore({ ...FULL, plot: -4 })).toBe(80);
    expect(lifeDoctorScore({ plot: 99, character: 99, causality: 99, retention: 99, emotion: 99, originality: 99, dialogue: 99, ending: 99 })).toBe(100);
  });

  it("điểm lẻ làm tròn rồi kẹp; giá trị không hợp lệ tính 0", () => {
    expect(lifeDoctorScore({ ...SEVENTY_TWO, plot: 14.6 })).toBe(73);
    expect(lifeDoctorScore({ ...FULL, dialogue: Number.NaN })).toBe(95);
  });
});

describe("lifeDoctorPrompt (AC-5)", () => {
  const paras = ["Đoạn không", "Đoạn một"];

  it("có hồ sơ: chèn hồ sơ để đối chiếu, kèm rubric, luật kênh, mô-típ cấm, đoạn đánh số", () => {
    const { prompt } = lifeDoctorPrompt({ paras, bibleText: "NỘI-DUNG-HỒ-SƠ" });
    expect(prompt).toContain("HỒ SƠ TRUYỆN");
    expect(prompt).toContain("NỘI-DUNG-HỒ-SƠ");
    for (const axis of LIFE_DOCTOR_RUBRIC) expect(prompt).toContain(`${axis.id} (tối đa ${axis.max})`);
    for (const rule of LIFE_SCRIPT_RULES) expect(prompt).toContain(rule);
    for (const trope of LIFE_FORBIDDEN_TROPES) expect(prompt).toContain(trope.label);
    expect(prompt).toContain("[1] Đoạn một");
  });

  it("không có hồ sơ: bỏ phần đối chiếu, không ném lỗi", () => {
    const { prompt } = lifeDoctorPrompt({ paras });
    expect(prompt).not.toContain("HỒ SƠ TRUYỆN");
    expect(prompt).toContain("bỏ phần đối chiếu hồ sơ");
  });

  it("lỗi cấu trúc dặn ghi vào reasons, chỉ lỗi mức đoạn mới là issues", () => {
    const { prompt } = lifeDoctorPrompt({ paras });
    expect(prompt).toMatch(/reasons:[\s\S]*bí mật lộ sớm[\s\S]*cảnh thừa/);
    expect(prompt).toMatch(/issues: CHỈ lỗi sửa được bằng viết lại một đoạn/);
  });
});

describe("lifeDoctorLintIssues (AC-9, case 19, 20)", () => {
  const filler = (n: number) => Array.from({ length: n }, (_, i) => `Đoạn ${i} bình thường.`);

  it("bắt câu sáo ở đúng đoạn 7, gắn nhãn [sáo]", () => {
    const paras = [...filler(7), "Bà khóc, nước mắt tuôn như mưa suốt đêm.", ...filler(2)];
    const issues = lifeDoctorLintIssues(paras);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ para: 7 });
    expect(issues[0].note).toContain("[sáo]");
  });

  it("vẫn bắt khi viết hoa hoặc dạng NFD", () => {
    const upper = "NƯỚC MẮT TUÔN NHƯ MƯA".normalize("NFD");
    expect(lifeDoctorLintIssues(["bình thường", upper]).map((i) => i.para)).toEqual([1]);
  });

  it("văn sạch → không có góp ý", () => {
    expect(lifeDoctorLintIssues(filler(3))).toEqual([]);
  });
});

describe("critiqueLifeScript (AC-7)", () => {
  const routes: Route[] = [{ provider: "codex-cli", model: "" }];
  const text = "Đoạn 0 sạch.\n\nĐoạn 1 sạch.\n\nĐoạn 2: nước mắt tuôn như mưa.";

  function aiReturning(verdict: unknown) {
    const generateJson = vi.fn(async () => verdict);
    return { ai: { generateJson, generateText: vi.fn() } as unknown as Ai, generateJson };
  }

  it("[case 28] bỏ score model tự cộng (95), dùng tổng bảng điểm do code tính (72)", async () => {
    const { ai } = aiReturning({ score: 95, breakdown: SEVENTY_TWO, reasons: ["bí mật lộ sớm"], bibleConflicts: [], issues: [] });
    const result = await critiqueLifeScript(ai, { text, routes });
    expect(result.score).toBe(72);
    expect(result.reasons).toEqual(["bí mật lộ sớm"]);
    expect(result.breakdown).toEqual(SEVENTY_TWO);
  });

  it("gọi AI với tuyến critic, vai critic, trần 6000 token và hồ sơ trong prompt", async () => {
    const { ai, generateJson } = aiReturning({ breakdown: FULL, reasons: [], bibleConflicts: [], issues: [] });
    await critiqueLifeScript(ai, { text, routes, bibleText: "HỒ-SƠ-X" });
    const request = generateJson.mock.calls[0] as unknown as [{ routes: Route[]; role: string; maxOutputTokens: number; prompt: string; schema: unknown }];
    expect(request[0].routes).toBe(routes);
    expect(request[0].role).toBe("critic");
    expect(request[0].maxOutputTokens).toBe(6000);
    expect(request[0].prompt).toContain("HỒ-SƠ-X");
    expect(request[0].schema).toBe(lifeDoctorSchema);
  });

  it("[case 23] bỏ góp ý ngoài biên / trùng, gộp góp ý model với lỗi sáo cùng đoạn, sắp theo đoạn", async () => {
    const { ai } = aiReturning({
      breakdown: FULL,
      reasons: [],
      bibleConflicts: [],
      issues: [
        { para: 2, kind: "pacing", note: "chậm" },
        { para: 2, kind: "pacing", note: "chậm" },
        { para: 9, kind: "logic", note: "ngoài biên" },
        { para: -1, kind: "logic", note: "âm" },
        { para: 0, kind: "hook", note: "mở yếu" },
      ],
    });
    const { issues } = await critiqueLifeScript(ai, { text, routes });
    expect(issues.map((i) => [i.para, i.note.startsWith("[sáo]") ? "sáo" : i.note])).toEqual([
      [0, "mở yếu"],
      [2, "chậm"],
      [2, "sáo"],
    ]);
  });

  it("[AC-9] điểm 85 mà văn có câu sáo vẫn trả issue để Script Editor sửa", async () => {
    const { ai } = aiReturning({ breakdown: { ...FULL, plot: 15, emotion: 5 }, reasons: [], bibleConflicts: [], issues: [] });
    const result = await critiqueLifeScript(ai, { text, routes });
    expect(result.score).toBe(85);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0].para).toBe(2);
  });
});
