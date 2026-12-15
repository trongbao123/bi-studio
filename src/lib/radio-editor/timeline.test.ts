import { describe, expect, it } from "vitest";
import { visibleCues } from "./timeline";

describe("AC-2 · cửa sổ timeline RADIO", () => {
  const cues = Array.from({ length: 5400 }, (_, index) => ({ start: index, end: index + 1 }));

  it("chỉ đưa các câu giao với viewport vào DOM, kể cả khi tua giữa câu", () => {
    expect(visibleCues({ cues, start: 2700.5, end: 2710 })).toEqual(cues.slice(2700, 2710));
  });

  it("trả cửa sổ rỗng khi cuộn qua câu cuối", () => {
    expect(visibleCues({ cues, start: 5400, end: 5410 })).toEqual([]);
  });
});

it("mobile default gives the shortest cue a 32px touch target", async () => {
  const { defaultTimelineScale } = await import("./timeline");
  const cues = [{ start: 0, end: 2 }, { start: 2, end: 2.5 }];
  expect(defaultTimelineScale(cues, true) * 0.5).toBeGreaterThanOrEqual(32);
  expect(defaultTimelineScale(cues, false)).toBe(6);
});
