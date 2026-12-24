import { describe, expect, it } from "vitest";
import { usesEnterItself } from "./keyboard-target";

const elementIn = ({ isControl, isRowLink }: { isControl: boolean; isRowLink: boolean }) => {
  const control = { matches: () => isRowLink };

  return { closest: () => (isControl ? control : null) };
};

describe("phím Enter", () => {
  it("AC-9: vừa bấm chuột vào dòng thì Enter vẫn mở tiến trình của video đang chọn", () => {
    expect(usesEnterItself(elementIn({ isControl: true, isRowLink: true }))).toBe(false);
  });

  it("nút, ô chọn và liên kết khác tự dùng Enter; vùng trống thì không", () => {
    expect(usesEnterItself(elementIn({ isControl: true, isRowLink: false }))).toBe(true);
    expect(usesEnterItself(elementIn({ isControl: false, isRowLink: false }))).toBe(false);
  });
});
