import { describe, expect, it } from "vitest";
import { ScoreKind } from "./enums/ScoreKind.enum";
import { ScoreTone } from "./enums/ScoreTone.enum";
import { describeScore } from "./score";

describe("describeScore", () => {
  it("AC-8: Doctor chuyện đời 80 đạt, 79 cần xem, 70 cần xem, 69 chưa đạt", () => {
    expect(describeScore(ScoreKind.Doctor, "chuyen-doi", 80)?.tone).toBe(ScoreTone.Ok);
    expect(describeScore(ScoreKind.Doctor, "chuyen-doi", 79)?.tone).toBe(ScoreTone.Warn);
    expect(describeScore(ScoreKind.Doctor, "chuyen-doi", 70)?.tone).toBe(ScoreTone.Warn);
    expect(describeScore(ScoreKind.Doctor, "chuyen-doi", 69)?.tone).toBe(ScoreTone.Bad);
  });

  it("AC-8: Doctor lịch sử chỉ hai mức, đạt từ 75", () => {
    expect(describeScore(ScoreKind.Doctor, "lich-su", 75)).toEqual({ label: "Doctor", value: 75, tone: ScoreTone.Ok, verdict: "Đạt" });
    expect(describeScore(ScoreKind.Doctor, "lich-su", 74)?.tone).toBe(ScoreTone.Bad);
    expect(describeScore(ScoreKind.Doctor, "lich-su", 74)?.verdict).toBe("Chưa đạt");
  });

  it("AC-8: QC đạt từ 80, cần xem 70–79, dưới 70 chưa đạt", () => {
    expect(describeScore(ScoreKind.Qc, "lich-su", 80)?.tone).toBe(ScoreTone.Ok);
    expect(describeScore(ScoreKind.Qc, "lich-su", 79)?.tone).toBe(ScoreTone.Warn);
    expect(describeScore(ScoreKind.Qc, "chuyen-doi", 69)?.tone).toBe(ScoreTone.Bad);
  });

  it("AC-8: thiếu điểm thì không có chỉ số (null), điểm làm tròn khi hiển thị", () => {
    expect(describeScore(ScoreKind.Qc, "lich-su", null)).toBeNull();
    expect(describeScore(ScoreKind.Doctor, "chuyen-doi", 82.6)?.value).toBe(83);
  });
});
