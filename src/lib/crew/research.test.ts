import { describe, expect, it } from "vitest";
import { medianViews, outliers } from "./research";

describe("outliers", () => {
  const sample = (views: number, channelMedian: number) => ({ views, publishedAt: new Date("2026-12-01"), channelMedian });

  it("median kênh 10k, video 40k (≥3x) → outlier", () => {
    expect(outliers([sample(40_000, 10_000)])).toHaveLength(1);
  });

  it("median kênh 10k, video 25k (<3x) → không outlier", () => {
    expect(outliers([sample(25_000, 10_000)])).toHaveLength(0);
  });

  it("đúng ngưỡng 3x (30k) → outlier (biên bao gồm)", () => {
    expect(outliers([sample(30_000, 10_000)])).toHaveLength(1);
  });

  it("trung vị 0 (kênh chưa có dữ liệu) → không bao giờ outlier dù view cao", () => {
    expect(outliers([sample(1_000_000, 0)])).toHaveLength(0);
  });

  it("factor tuỳ chỉnh (2x) → 25k cũng thành outlier", () => {
    expect(outliers([sample(25_000, 10_000)], 2)).toHaveLength(1);
  });
});

describe("medianViews", () => {
  it("rỗng → 0", () => expect(medianViews([])).toBe(0));
  it("số lẻ phần tử → giá trị giữa", () => expect(medianViews([10, 30, 20])).toBe(20));
  it("số chẵn phần tử → trung bình 2 giá trị giữa", () => expect(medianViews([10, 20, 30, 40])).toBe(25));
});
