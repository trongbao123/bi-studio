import { describe, expect, it } from "vitest";
import { parseDoctorScoreArg } from "./doctor-score-arg";

describe("parseDoctorScoreArg", () => {
  it("tách danh sách id chương ngăn bằng + hoặc phẩy, bỏ trùng", () => {
    expect(parseDoctorScoreArg("doctorscore:38+33,38")).toEqual([38, 33]);
  });

  it("từ chối id không phải số nguyên dương", () => {
    expect(() => parseDoctorScoreArg("doctorscore:38+abc")).toThrow();
    expect(() => parseDoctorScoreArg("doctorscore:")).toThrow();
  });
});
