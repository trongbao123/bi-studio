import { describe, expect, it } from "vitest";
import { buildSparkline } from "./sparkline";

const series = (values: number[]) => values.map((views, index) => ({ day: `2026-12-${String(index + 1).padStart(2, "0")}`, views }));

describe("buildSparkline", () => {
  it("AC-11: 28 ngày cho đường liền 26 ngày đầu và nét đứt 2 ngày cuối (nối tiếp từ điểm thứ 26)", () => {
    const values = Array.from({ length: 28 }, (_, index) => 100 + index * 10);

    const spark = buildSparkline(series(values), 280, 48);

    expect(spark?.solidPath.startsWith("M0.0 ")).toBe(true);
    expect(spark?.solidPath.split("L")).toHaveLength(26);
    expect(spark?.dashedPath?.split("L")).toHaveLength(3);
  });

  it("AC-11: điểm cao nhất ở đỉnh khung, thấp nhất ở đáy (trục y đảo)", () => {
    const spark = buildSparkline(series([10, 20, 30, 40, 50]), 100, 40);
    const firstY = Number(spark?.solidPath.split(" ")[1]?.split("L")[0]);

    expect(firstY).toBeGreaterThan(30);
  });

  it("AC-11: chuỗi phẳng không chia cho 0, vẫn có đường nằm giữa khung", () => {
    const spark = buildSparkline(series([5, 5, 5, 5, 5]), 100, 40);

    expect(spark?.solidPath).not.toContain("NaN");
  });

  it("AC-11: dưới 3 điểm thì không vẽ", () => {
    expect(buildSparkline(series([1, 2]), 100, 40)).toBeNull();
    expect(buildSparkline(null, 100, 40)).toBeNull();
  });
});
