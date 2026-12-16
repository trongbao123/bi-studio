import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import type { Ai } from "./editor";
import { lifeScriptRules } from "./life";
import { lifeDisqualifiers, lifeForbiddenTropes, lifeStyleMaster } from "./life-direction";
import {
  critiqueLifeScript,
  LIFE_DOCTOR_BLOCK_SCORE,
  LIFE_DOCTOR_PASS_SCORE,
  LIFE_DOCTOR_CRITICAL_SCORE_CAP,
  LIFE_DOCTOR_LEGACY_RUBRIC,
  LIFE_DOCTOR_RUBRIC,
  lifeDoctorCriteria,
  lifeDoctorLintIssues,
  lifeDoctorPrompt,
  lifeDoctorRubricFor,
  lifeDoctorSchema,
  lifeDoctorScore,
  type LifeDoctorBreakdown,
} from "./life-doctor";

vi.mock("./life-reference", () => ({ getLifeReference: async () => ({ lesson: "Nhóm mẫu có 5/8 móc đối thoại." }) }));

/** Cụm sáo giả (ngắn) cài riêng cho test. */
const TEST_CLICHE = "khóc ròng";

/** Marker của ghi chú lỗi sáo (kho prompt giả). */
const CLICHE_NOTE = "[life.doctor_cliche_note]";

beforeEach(() => {
  installPromptPack({ ...buildFixturePack(), "life.cliche_phrases": { list: [TEST_CLICHE] } });
});

afterEach(() => installPromptPack(buildFixturePack()));

const FULL: LifeDoctorBreakdown = { plot: 20, escalation: 20, causality: 15, agency: 15, originality: 10, retention: 10, climax: 10 };
const SEVENTY_TWO: LifeDoctorBreakdown = { plot: 14, escalation: 14, causality: 11, agency: 11, originality: 7, retention: 7, climax: 8 };

describe("rubric 7 trục", () => {
  it("tổng trần đúng 100 theo 20/20/15/15/10/10/10 và khớp khoá breakdown của schema", () => {
    expect(LIFE_DOCTOR_RUBRIC.map((axis) => axis.max)).toEqual([20, 20, 15, 15, 10, 10, 10]);
    expect(LIFE_DOCTOR_RUBRIC.reduce((sum, axis) => sum + axis.max, 0)).toBe(100);
    expect(lifeDoctorSchema.shape.turnCount.safeParse(0).success).toBe(true);
    expect(lifeDoctorSchema.shape.turnCount.safeParse(-1).success).toBe(false);
    expect(lifeDoctorSchema.shape.turnCount.safeParse(1.5).success).toBe(false);
    expect(Object.keys(lifeDoctorSchema.shape.breakdown.shape).sort()).toEqual(LIFE_DOCTOR_RUBRIC.map((axis) => axis.id).sort());
  });

  it("thang cũ 8 trục vẫn đọc được từ điểm đã lưu; khoá lạ → null", () => {
    expect(lifeDoctorRubricFor({ plot: 16, character: 12, causality: 11, retention: 10, emotion: 12, originality: 7, dialogue: 4, ending: 4 })).toBe(LIFE_DOCTOR_LEGACY_RUBRIC);
    expect(lifeDoctorRubricFor(FULL)).toBe(LIFE_DOCTOR_RUBRIC);
    expect(lifeDoctorRubricFor({ plot: 1 })).toBeNull();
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
    expect(lifeDoctorScore({ plot: 99, escalation: 99, causality: 99, agency: 99, originality: 99, retention: 99, climax: 99 })).toBe(100);
  });

  it("điểm lẻ làm tròn rồi kẹp; giá trị không hợp lệ tính 0", () => {
    expect(lifeDoctorScore({ ...SEVENTY_TWO, plot: 14.6 })).toBe(73);
    expect(lifeDoctorScore({ ...FULL, climax: Number.NaN })).toBe(90);
  });

  it("dính lỗi loại ngay → tổng không vượt trần dưới ngưỡng chặn, dù các trục đủ 100", () => {
    expect(lifeDoctorScore(FULL, ["phu-thuoc-twist-cuoi"])).toBe(LIFE_DOCTOR_CRITICAL_SCORE_CAP);
    expect(LIFE_DOCTOR_CRITICAL_SCORE_CAP).toBeLessThan(LIFE_DOCTOR_BLOCK_SCORE);
    expect(lifeDoctorScore({ ...FULL, plot: 0, escalation: 0 }, ["ket-bai-giang"])).toBe(60);
  });
});

describe("lifeDoctorPrompt (AC-5)", () => {
  const paras = ["Đoạn không", "Đoạn một"];

  it("có hồ sơ: chèn hồ sơ để đối chiếu, kèm rubric, luật kênh, mô-típ cấm, đoạn đánh số", () => {
    const { prompt } = lifeDoctorPrompt({ paras, bibleText: "NỘI-DUNG-HỒ-SƠ" });
    expect(prompt).toContain("[life.doctor_bible_section]");
    expect(prompt).toContain("NỘI-DUNG-HỒ-SƠ");
    for (const axis of lifeDoctorCriteria()) expect(prompt).toContain(`${axis.id} (tối đa ${axis.max}): ${axis.criterion}`);
    for (const rule of lifeScriptRules()) expect(prompt).toContain(rule);
    for (const trope of lifeForbiddenTropes()) expect(prompt).toContain(trope.label);
    expect(prompt).toContain("[1] Đoạn một");
  });

  it("không có hồ sơ: bỏ phần đối chiếu, không ném lỗi", () => {
    const { prompt } = lifeDoctorPrompt({ paras });
    expect(prompt).toContain(lifeStyleMaster());
    expect(prompt).not.toContain("[life.doctor_bible_section]");
    expect(prompt).toContain("[life.doctor_no_bible_note]");
  });

  it("có danh sách loại ngay, các điều cần phát hiện, Doctor là người phản biện không viết lại", () => {
    const { prompt, system } = lifeDoctorPrompt({ paras });
    for (const d of lifeDisqualifiers()) expect(prompt).toContain(d.label);
    expect(prompt).toContain("[life.doctor_detects]");
    expect(system).toContain("[life.doctor_system]");
    expect(prompt).toContain("[life.doctor_prompt]");
  });

  it("lỗi cấu trúc dặn ghi vào findings, chỉ lỗi mức đoạn mới là issues", () => {
    const { prompt } = lifeDoctorPrompt({ paras });
    expect(prompt).toContain("[life.doctor_detects]");
    expect(prompt).toContain("[life.doctor_prompt]");
  });
});

describe("lifeDoctorLintIssues (AC-9, case 19, 20)", () => {
  const filler = (n: number) => Array.from({ length: n }, (_, i) => `Đoạn ${i} bình thường.`);

  it("bắt câu sáo ở đúng đoạn 7, gắn nhãn [sáo]", () => {
    const paras = [...filler(7), "Bà khóc ròng suốt đêm.", ...filler(2)];
    const issues = lifeDoctorLintIssues(paras);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ para: 7 });
    expect(issues[0].note).toContain(CLICHE_NOTE);
  });

  it("vẫn bắt khi viết hoa hoặc dạng NFD", () => {
    const upper = "KHÓC RÒNG".normalize("NFD");
    expect(lifeDoctorLintIssues(["bình thường", upper]).map((i) => i.para)).toEqual([1]);
  });

  it("văn sạch → không có góp ý", () => {
    expect(lifeDoctorLintIssues(filler(3))).toEqual([]);
  });
});

describe("critiqueLifeScript (AC-7)", () => {
  const text = "Đoạn 0 sạch.\n\nĐoạn 1 sạch.\n\nĐoạn 2: khóc ròng.";

  function aiReturning(verdict: unknown) {
    const generateJson = vi.fn(async () => verdict);
    return { ai: { generateJson, generateText: vi.fn() } as unknown as Ai, generateJson };
  }

  it("[case 28] bỏ score model tự cộng (95), dùng tổng bảng điểm do code tính (72)", async () => {
    const finding = { location: "hồi 3", problem: "bí mật lộ sớm", severity: "major", fix: "dời sang hồi 4" };
    const { ai } = aiReturning({ score: 95, breakdown: SEVENTY_TWO, findings: [finding], disqualifiers: [], bibleConflicts: [], issues: [] });
    const result = await critiqueLifeScript(ai, { text });
    expect(result.score).toBe(72);
    expect(result.reasons).toEqual(["[major] hồi 3 — bí mật lộ sớm → dời sang hồi 4"]);
    expect(result.findings).toEqual([finding]);
    expect(result.breakdown).toEqual(SEVENTY_TWO);
  });

  it("lỗi loại ngay: điểm bị chặn dưới ngưỡng, reasons liệt kê lỗi loại ngay trước nhận xét nặng", async () => {
    const minor = { location: "đoạn 1", problem: "thoại lặp", severity: "minor", fix: "gọn lại" };
    const critical = { location: "toàn truyện", problem: "kết bằng bài giảng", severity: "critical", fix: "kết bằng hành động" };
    const { ai } = aiReturning({ breakdown: FULL, findings: [minor, critical], disqualifiers: ["ket-bai-giang"], bibleConflicts: [], issues: [] });
    const result = await critiqueLifeScript(ai, { text });
    expect(result.score).toBe(LIFE_DOCTOR_CRITICAL_SCORE_CAP);
    expect(result.reasons[0]).toContain("[life.doctor_disqualified_reason]");
    expect(result.reasons[1]).toContain("[critical]");
    expect(result.reasons[2]).toContain("[minor]");
  });

  it("gọi AI với job script-critic, trần 6000 token và hồ sơ trong prompt", async () => {
    const { ai, generateJson } = aiReturning({ breakdown: FULL, findings: [], disqualifiers: [], bibleConflicts: [], issues: [] });
    await critiqueLifeScript(ai, { text, bibleText: "HỒ-SƠ-X" });
    const request = generateJson.mock.calls[0] as unknown as [{ job: string; maxOutputTokens: number; prompt: string; schema: unknown }];
    expect(request[0].job).toBe("script-critic");
    expect(request[0].maxOutputTokens).toBe(6000);
    expect(request[0].prompt).toContain("HỒ-SƠ-X");
    expect(request[0].schema).toBe(lifeDoctorSchema);
    expect(request[0].prompt).toContain("Nhóm mẫu có 5/8 móc đối thoại.");
  });

  it("[case 23] bỏ góp ý ngoài biên / trùng, gộp góp ý model với lỗi sáo cùng đoạn, sắp theo đoạn", async () => {
    const { ai } = aiReturning({
      breakdown: FULL,
      findings: [], disqualifiers: [],
      bibleConflicts: [],
      issues: [
        { para: 2, kind: "pacing", note: "chậm" },
        { para: 2, kind: "pacing", note: "chậm" },
        { para: 9, kind: "logic", note: "ngoài biên" },
        { para: -1, kind: "logic", note: "âm" },
        { para: 0, kind: "hook", note: "mở yếu", act: 1 },
      ],
    });
    const { issues } = await critiqueLifeScript(ai, { text });
    expect(issues[0]).toMatchObject({ act: 1, excerpt: "Đoạn 0 sạch." });
    expect(issues.map((i) => [i.para, i.note.startsWith(CLICHE_NOTE) ? "sáo" : i.note])).toEqual([
      [0, "mở yếu"],
      [2, "chậm"],
      [2, "sáo"],
    ]);
  });

  it("[AC-9] điểm 85 mà văn có câu sáo vẫn trả issue để Script Editor sửa", async () => {
    const { ai } = aiReturning({ breakdown: { ...FULL, plot: 10, climax: 5 }, findings: [], disqualifiers: [], bibleConflicts: [], issues: [] });
    const result = await critiqueLifeScript(ai, { text });
    expect(result.score).toBe(85);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0].para).toBe(2);
  });
});

describe("critiqueLifeScript giọng kể (LIFE-NARRATION)", () => {
  const DASH = "— Mẹ hỏi có được không.";
  const NARRATED = "Bà Nguyệt đặt đôi đũa xuống, nhìn ra khoảng sân ướt mưa và nghĩ về những năm tháng đã qua.";
  const dialogueHeavy = [...Array.from({ length: 70 }, () => NARRATED.repeat(2)), ...Array.from({ length: 80 }, () => DASH), "Bà nhắm mắt ngủ."].join("\n\n");

  it("thoại dày và thiếu đoạn chiêm nghiệm: thêm nhận xét major để Doctor sửa và kẹp điểm dưới ngưỡng đạt dù các trục đủ 100", async () => {
    const generateJson = vi.fn(async () => ({ breakdown: FULL, findings: [], disqualifiers: [], bibleConflicts: [], issues: [] }));
    const ai = { generateJson, generateText: vi.fn() } as unknown as Ai;
    const result = await critiqueLifeScript(ai, { text: dialogueHeavy });

    expect(result.score).toBe(LIFE_DOCTOR_PASS_SCORE - 1);
    expect(result.findings.every(finding => finding.severity === "major")).toBe(true);
    expect(result.findings.length).toBeGreaterThanOrEqual(2);
    expect(result.reasons.join("\n")).toContain("chiêm nghiệm");
  });
});

describe("ngưỡng đạt Script Doctor", () => {
  it("chủ kênh chốt 16/12/2026: hạ về 80 — truyện từ 80/100 trở lên là qua, chủ kênh tự đọc và duyệt", async () => {
    const { LIFE_DOCTOR_PASS_SCORE } = await import("./life-doctor");
    expect(LIFE_DOCTOR_PASS_SCORE).toBe(80);
  });
});
