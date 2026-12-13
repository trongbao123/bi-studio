import { describe, expect, it, vi } from "vitest";
import { createDeviceTierMemo } from "./device-tier";
import type { Tier } from "./tier";

function measureByMotion() {
  return vi.fn((reducedMotion: boolean): Tier => (reducedMotion ? "poster" : "cinematic"));
}

describe("createDeviceTierMemo", () => {
  it("cùng trạng thái giảm chuyển động thì đo một lần cho cả phiên", () => {
    const measure = measureByMotion();
    const tierFor = createDeviceTierMemo(measure);
    expect(tierFor(false)).toBe("cinematic");
    expect(tierFor(false)).toBe("cinematic");
    expect(measure).toHaveBeenCalledTimes(1);
  });

  it("đổi giảm chuyển động thì đo lại, đổi ngược lại cũng đo lại", () => {
    const measure = measureByMotion();
    const tierFor = createDeviceTierMemo(measure);
    expect(tierFor(false)).toBe("cinematic");
    expect(tierFor(true)).toBe("poster");
    expect(tierFor(false)).toBe("cinematic");
    expect(measure.mock.calls.map(([reduced]) => reduced)).toEqual([false, true, false]);
  });
});
