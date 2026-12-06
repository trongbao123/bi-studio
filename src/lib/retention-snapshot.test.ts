import { describe, expect, it } from "vitest";
import { watchPercentAt } from "./retention-snapshot";

const CURVE = [
  { ratio: 0.1, watch: 0.9, relative: 0.5 },
  { ratio: 0.2, watch: 0.7, relative: 0.5 },
  { ratio: 0.5, watch: 0.4, relative: 0.5 },
];

describe("watchPercentAt", () => {
  it("lấy điểm gần mốc giây nhất và đổi ra phần trăm nguyên", () => {
    // video 100s: giây 30 → ratio 0.3, gần ratio 0.2 (0.7) hơn ratio 0.5.
    expect(watchPercentAt(CURVE, 30, 100)).toBe(70);
  });

  it("video ngắn hơn mốc giây thì trả null, không ngoại suy", () => {
    expect(watchPercentAt(CURVE, 60, 50)).toBeNull();
  });

  it("chưa có điểm đo nào thì trả null", () => {
    expect(watchPercentAt([], 30, 100)).toBeNull();
  });
});
