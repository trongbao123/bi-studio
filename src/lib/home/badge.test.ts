import { describe, expect, it } from "vitest";
import { badgeText } from "./badge";

describe("badgeText", () => {
  it("AC-19: 0 việc thì không hiện badge", () => {
    expect(badgeText(0)).toBeNull();
  });

  it("AC-19: 99 hiện nguyên số, 100 trở lên hiện 99+", () => {
    expect(badgeText(99)).toBe("99");
    expect(badgeText(100)).toBe("99+");
    expect(badgeText(2500)).toBe("99+");
  });

  it("AC-19: số âm hoặc không hợp lệ coi như không có", () => {
    expect(badgeText(-3)).toBeNull();
    expect(badgeText(Number.NaN)).toBeNull();
  });
});
