import { describe, expect, it } from "vitest";
import { QC_CRITERIA, type QcCriterion, type QcWindowVerdict } from "./qc-types";
import { decide, normalizeQcThresholds, scoreVideo, type QcDecisionInput } from "./qc-score";

/** Verdict với mọi tiêu chí cùng một điểm, trừ các tiêu chí ghi đè trong `overrides` (dùng `null` để đánh dấu không áp dụng). */
function verdict(score: number, overrides: Partial<Record<QcCriterion, number | null>> = {}): QcWindowVerdict {
  const scores = {} as Record<QcCriterion, number | null>;
  for (const criterion of QC_CRITERIA) scores[criterion] = criterion in overrides ? (overrides[criterion] as number | null) : score;
  return { scores, issues: [] };
}

describe("scoreVideo", () => {
  it("mọi tiêu chí cùng điểm → điểm tổng bằng điểm đó, không phụ thuộc trọng số", () => {
    const result = scoreVideo([verdict(80)], { pass: true, technicalScore: 80 });
    expect(result.score).toBe(80);
    expect(result.aiCoverage).toBe(1);
  });

  it("characterConsistency null ở mọi cửa sổ → trọng số 15% chia lại theo tỉ lệ cho tiêu chí còn lại, tổng vẫn 100", () => {
    const window = verdict(100, { characterConsistency: null, musicSfx: 0 });
    const result = scoreVideo([window], { pass: true, technicalScore: 100 });
    expect(result.byCriterion.characterConsistency).toBeNull();
    // Trọng số còn lại (loại characterConsistency 15) = 85; musicSfx 10 còn các tiêu chí khác 100.
    // (20*100 + 20*100 + 15*0 + 10*100 + 5*100 + 5*100) / 85 = 7500/85.
    expect(result.score).toBeCloseTo(7500 / 85, 6);
  });

  it("có cửa sổ bị skip (hết quota Gemini) → aiCoverage < 1, điểm vẫn tính từ cửa sổ còn lại", () => {
    const result = scoreVideo([verdict(90), "skipped"], { pass: true, technicalScore: 90 });
    expect(result.aiCoverage).toBe(0.5);
    expect(result.score).toBe(90);
  });

  it("mọi cửa sổ bị skip → điểm tổng null (technical một mình từ QC máy không được coi là đã chấm xong)", () => {
    const result = scoreVideo(["skipped", "skipped"], { pass: true, technicalScore: 100 });
    expect(result.aiCoverage).toBe(0);
    expect(result.score).toBeNull();
    for (const criterion of QC_CRITERIA) {
      if (criterion === "technical") continue;
      expect(result.byCriterion[criterion]).toBeNull();
    }
  });

  it("video không có cửa sổ nào (rỗng) → điểm tổng null, aiCoverage 0", () => {
    const result = scoreVideo([], { pass: true, technicalScore: 100 });
    expect(result.score).toBeNull();
    expect(result.aiCoverage).toBe(0);
  });

  it("technical lấy từ QC máy, không lấy từ điểm technical trong verdict AI", () => {
    const result = scoreVideo([verdict(50, { technical: 10 })], { pass: true, technicalScore: 77 });
    expect(result.byCriterion.technical).toBe(77);
  });
});

describe("decide", () => {
  const base: QcDecisionInput = { score: 93, aiCoverage: 1, machinePass: true, round: 0, policy: "hybrid" };

  it("QC máy trượt, còn vòng sửa → revise", () => {
    expect(decide({ ...base, machinePass: false, round: 0 })).toBe("revise");
    expect(decide({ ...base, machinePass: false, round: 1 })).toBe("revise");
  });

  it("QC máy trượt, hết vòng sửa (round = 2) → held", () => {
    expect(decide({ ...base, machinePass: false, round: 2 })).toBe("held");
  });

  it("hybrid, 93 điểm, coverage đủ → publish", () => {
    expect(decide({ ...base, score: 93, aiCoverage: 1 })).toBe("publish");
  });

  it("hybrid, 85 điểm, round 0 → light_fix", () => {
    expect(decide({ ...base, score: 85, round: 0 })).toBe("light_fix");
  });

  it.each(["hybrid", "auto", "approve"] as const)("requires complete QC and repairs substandard exports (%s)", (policy) => {
    for (const aiCoverage of [0, 0.5, Number.NaN]) {
      expect(decide({ ...base, policy, aiCoverage })).toBe("held");
    }
    for (const score of [null, Number.NaN]) {
      expect(decide({ ...base, policy, score })).toBe("held");
    }
    for (const score of [55, 70, 85]) {
      expect(decide({ ...base, policy, score, round: 1 })).toBe("revise");
      expect(decide({ ...base, policy, score, round: 2 })).toBe("held");
    }
    expect(decide({ ...base, policy, hasMajorIssue: true })).toBe("revise");
  });

  it.each(["hybrid", "auto", "approve"] as const)("QC AI thiếu vì hạ tầng, QC máy đạt → vào Chờ duyệt, không tự đăng, không giữ lại (%s)", (policy) => {
    expect(decide({ ...base, policy, score: null, aiCoverage: 0, aiUnavailable: true, editorialStatus: "review" })).toBe("approval");
    expect(decide({ ...base, policy, score: 93, aiCoverage: 0.5, aiUnavailable: true, editorialStatus: "review" })).toBe("approval");
  });

  it("hạ tầng thiếu QC AI KHÔNG nới các cổng khác: QC máy trượt / lỗi nghiêm trọng / cần sửa / điểm phần đã chấm dưới ngưỡng đạt", () => {
    const infra = { ...base, score: null, aiCoverage: 0, aiUnavailable: true, editorialStatus: "review" as const };
    expect(decide({ ...infra, machinePass: false })).toBe("revise");
    expect(decide({ ...infra, hasMajorIssue: true })).toBe("revise");
    expect(decide({ ...infra, editorialStatus: "repair" })).toBe("revise");
    expect(decide({ ...base, score: 85, aiCoverage: 0.5, aiUnavailable: true, editorialStatus: "review" })).toBe("held");
    expect(decide({ ...base, score: 70, aiCoverage: 0.5, aiUnavailable: true, round: 2 })).toBe("held");
  });

  it("thiếu QC AI không phải do hạ tầng (aiUnavailable vắng/false) vẫn held", () => {
    expect(decide({ ...base, score: null, aiCoverage: 0, editorialStatus: "review" })).toBe("held");
    expect(decide({ ...base, score: null, aiCoverage: 0, aiUnavailable: false })).toBe("held");
  });

  it("policy auto, 93 điểm → publish", () => {
    expect(decide({ ...base, policy: "auto", score: 93, round: 0 })).toBe("publish");
  });

  it("policy approve, 95 điểm → approval (approve không bao giờ tự đăng)", () => {
    expect(decide({ ...base, policy: "approve", score: 95, round: 0 })).toBe("approval");
  });

  it("ngưỡng tuỳ chỉnh (thresholds) thắng ngưỡng mặc định", () => {
    expect(decide({ ...base, score: 70, thresholds: { pass: 90, light: 80, revise: 50 } })).toBe("revise");
    expect(decide({ ...base, score: 40, thresholds: { pass: 90, light: 80, revise: 50 } })).toBe("revise");
  });
});

describe("normalizeQcThresholds", () => {
  it("dữ liệu hợp lệ → giữ nguyên", () => {
    expect(normalizeQcThresholds({ pass: 92, light: 82, revise: 55 })).toEqual({ pass: 92, light: 82, revise: 55 });
  });

  it("thiếu/sai hình dạng → rơi về mặc định 90/80/60", () => {
    expect(normalizeQcThresholds(undefined)).toEqual({ pass: 90, light: 80, revise: 60 });
    expect(normalizeQcThresholds({ pass: "90" })).toEqual({ pass: 90, light: 80, revise: 60 });
  });

  it("thứ tự sai (pass ≤ light hoặc light ≤ revise) → rơi về nguyên bộ mặc định, không vá từng trường", () => {
    expect(normalizeQcThresholds({ pass: 70, light: 80, revise: 60 })).toEqual({ pass: 90, light: 80, revise: 60 });
    expect(normalizeQcThresholds({ pass: 90, light: 60, revise: 60 })).toEqual({ pass: 90, light: 80, revise: 60 });
  });
});
