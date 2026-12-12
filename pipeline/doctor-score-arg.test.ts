import { describe, expect, it } from "vitest";
import { parseDoctorFixArg, parseDoctorScoreArg } from "./doctor-score-arg";

describe("parseDoctorScoreArg", () => {
  it("tách danh sách id chương ngăn bằng + hoặc phẩy, bỏ trùng", () => {
    expect(parseDoctorScoreArg("doctorscore:38+33,38")).toEqual([38, 33]);
  });

  it("từ chối id không phải số nguyên dương", () => {
    expect(() => parseDoctorScoreArg("doctorscore:38+abc")).toThrow();
    expect(() => parseDoctorScoreArg("doctorscore:")).toThrow();
  });
});

describe("parseDoctorFixArg", () => {
  it("tách danh sách id chương của lệnh doctorfix, bỏ trùng", () => {
    expect(parseDoctorFixArg("doctorfix:10108+10109,10108")).toEqual([10108, 10109]);
  });

  it("từ chối thiếu id và báo đúng tên lệnh", () => {
    expect(() => parseDoctorFixArg("doctorfix:")).toThrow(/doctorfix/);
    expect(() => parseDoctorFixArg("doctorfix:-3")).toThrow(/doctorfix/);
  });
});
