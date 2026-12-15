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
