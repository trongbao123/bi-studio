import { describe, expect, it } from "vitest";
import { composeReturnNote, returnNoteTooLong } from "./return-notes";

describe("composeReturnNote", () => {
  it("định dạng mỗi ghi chú thành một dòng [mm:ss–mm:ss]", () => {
    expect(composeReturnNote([{ at: 2470, until: 2492, note: "ảnh lệch" }])).toBe("[41:10–41:32] ảnh lệch");
  });

  it("giờ ≥ 60 phút vẫn tính tổng phút", () => {
    expect(composeReturnNote([{ at: 4309, until: 4320, note: "x" }])).toBe("[71:49–72:00] x");
  });

  it("đệm số 0 và nối các dòng bằng xuống dòng", () => {
    expect(composeReturnNote([{ at: 5, until: 9, note: "a" }, { at: 60, until: 61, note: "b" }])).toBe("[00:05–00:09] a\n[01:00–01:01] b");
  });
});

describe("returnNoteTooLong", () => {
  it("vượt 2000 ký tự thì true", () => {
    expect(returnNoteTooLong("a".repeat(2001))).toBe(true);
    expect(returnNoteTooLong("a".repeat(2000))).toBe(false);
  });
});
