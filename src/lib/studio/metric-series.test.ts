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

it("groups active uploads and publication errors separately from rendering", async () => {
  const { pipelineStatusCounts } = await import("./metric-series");
  expect(pipelineStatusCounts([
    { status: "ready", uploadStatus: "uploading", total: 1 },
    { status: "ready", uploadStatus: "failed", total: 2 },
    { status: "queued", uploadStatus: "none", total: 3 },
    { status: "queued", uploadStatus: "failed", total: 1 },
  ])).toEqual([
    { status: "uploading", total: 1 }, { status: "upload_failed", total: 3 }, { status: "queued", total: 3 },
  ]);
});

it("identifies reported GPU minutes as a pipeline estimate and keeps missing days separate from zero", async () => {
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { GpuUsageView } = await import("@/components/crew/gpu-usage-view");
  const html = renderToStaticMarkup(createElement(GpuUsageView, { series: [{ day: "2026-12-02", value: 0 }] }));
  expect(html).toContain("ước tính");
  expect(html).toContain("khởi động");
});
