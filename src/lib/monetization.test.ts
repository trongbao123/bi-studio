import { describe, expect, it } from "vitest";
import { MONETIZATION_GOAL_HOURS, monetizationProgress } from "./monetization";

describe("monetizationProgress", () => {
  it("đổi phút sang giờ và tính phần trăm tới mốc", () => {
    const progress = monetizationProgress(MONETIZATION_GOAL_HOURS * 60 * 0.5);
    expect(progress.hours).toBeCloseTo(MONETIZATION_GOAL_HOURS / 2);
    expect(progress.percent).toBeCloseTo(50);
    expect(progress.reached).toBe(false);
  });

  it("đạt hoặc vượt mốc thì reached = true và phần trăm không vượt quá 100", () => {
    const progress = monetizationProgress(MONETIZATION_GOAL_HOURS * 60 * 2);
    expect(progress.reached).toBe(true);
    expect(progress.percent).toBe(100);
  });

  it("0 phút xem thì 0%, chưa đạt mốc", () => {
    const progress = monetizationProgress(0);
    expect(progress.hours).toBe(0);
    expect(progress.percent).toBe(0);
    expect(progress.reached).toBe(false);
  });
});
