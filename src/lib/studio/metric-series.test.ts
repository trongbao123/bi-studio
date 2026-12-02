import { describe, expect, it } from "vitest";
import { dailyMetricSeries } from "./metric-series";

describe("dailyMetricSeries", () => {
  it("uses seven calendar dates and distinguishes missing observations from recorded zero", () => {
    const series = dailyMetricSeries({
      lastDay: "2026-01-03",
      observations: [
        { day: "2025-12-27", value: 99 },
        { day: "2025-12-28", value: 0 },
        { day: "2026-01-03", value: 7 },
      ],
    });
    expect(series).toHaveLength(7);
    expect(series[0]).toEqual({ day: "2025-12-28", value: 0 });
    expect(series[1]).toEqual({ day: "2025-12-29", value: null });
    expect(series.at(-1)).toEqual({ day: "2026-01-03", value: 7 });
  });

  it("preserves an entirely unobserved period", () => {
    const series = dailyMetricSeries({ lastDay: "2026-11-01", observations: [] });
    expect(series.map(({ value }) => value)).toEqual(Array(7).fill(null));
    expect(series[0].day).toBe("2026-10-26");
  });
});

it("opens the selected incident attempt for a known role and leaves unknown roles unlinked", async () => {
  const { pressureAttemptHref } = await import("./metric-series");
  expect(pressureAttemptHref({ role: "director", attemptId: 517 })).toBe("/studio/crew?role=director&tab=execution&run=517");
  expect(pressureAttemptHref({ role: "legacy", attemptId: 517 })).toBeNull();
});
