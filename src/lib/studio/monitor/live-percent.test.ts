import { describe, expect, it } from "vitest";
import { livePercent } from "@/lib/studio";

describe("phần trăm ở thanh bên", () => {
  it.each([[0.0035650684931506, 0], [0.62499, 62], [1, 100], [null, null]])("AC-11 tỉ lệ %s hiện %s", (ratio, percent) => {
    expect(livePercent(ratio)).toBe(percent);
  });
});
