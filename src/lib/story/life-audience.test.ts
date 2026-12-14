import { describe, expect, it } from "vitest";
import { lifeAudienceBlock, type LifeVideoResult } from "./life-audience";

const NOW = new Date("2026-12-07T00:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);
const video = (title: string, views: number, age: number): LifeVideoResult => ({ title, views, publishedAt: daysAgo(age) });

describe("lifeAudienceBlock", () => {
  it("rỗng khi chưa đủ 3 video đủ tuổi", () => {
    expect(lifeAudienceBlock([video("A", 100, 5), video("B", 10, 5), video("C", 999, 1)], NOW)).toBe("");
  });

  it("xếp theo view/ngày, không theo tổng view", () => {
    const block = lifeAudienceBlock([video("Cũ nhiều view", 1000, 20), video("Mới tăng nhanh", 600, 3), video("Ế", 9, 10), video("Vừa", 300, 10)], NOW);
    const lines = block.split("\n");
    const lineOf = (title: string) => lines.findIndex((line) => line.includes(title));
    expect(block).toContain("[life.audience_block]");
    expect(lineOf("Mới tăng nhanh")).toBeLessThan(lineOf("Cũ nhiều view"));
    expect(lineOf("Ế")).toBeGreaterThan(lineOf("Cũ nhiều view"));
  });

  it("bỏ video mới đăng dưới 2 ngày", () => {
    const block = lifeAudienceBlock([video("A", 100, 5), video("B", 10, 5), video("C", 50, 5), video("Mới toanh", 5, 0.5)], NOW);
    expect(block).not.toContain("Mới toanh");
  });
});
