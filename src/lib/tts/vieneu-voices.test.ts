import { describe, expect, it } from "vitest";
import { isValidNarrator, narratorFor, narratorsOf } from "./vieneu-voices";

describe("narratorsOf", () => {
  const saved = { "7": { male: "Thái Sơn", female: "Thái Sơn", history: "Đức Trí", junk: "x" }, "8": "hỏng" };
  it("giữ giá trị hợp lệ, bỏ sai giới / lạ", () => {
    expect(narratorsOf(saved, 7)).toEqual({ male: "Thái Sơn", history: "Đức Trí" });
  });
  it("bộ chưa chọn / dữ liệu hỏng → rỗng", () => {
    expect(narratorsOf(saved, 9)).toEqual({});
    expect(narratorsOf(saved, 8)).toEqual({});
    expect(narratorsOf(null, 1)).toEqual({});
  });
});

describe("isValidNarrator / narratorFor", () => {
  it("ô nam/nữ đúng giới; lịch sử nhận cả hai", () => {
    expect(isValidNarrator("female", "Mỹ Duyên")).toBe(true);
    expect(isValidNarrator("female", "Đức Trí")).toBe(false);
    expect(isValidNarrator("history", "Mỹ Duyên")).toBe(true);
    expect(isValidNarrator("male", "Không Có")).toBe(false);
  });
  it("thiếu lựa chọn → mặc định", () => {
    expect(narratorFor("history", {})).toBe("Thanh Bình");
    expect(narratorFor("male", { male: "Thái Sơn" })).toBe("Thái Sơn");
  });
});
