import { describe, expect, it } from "vitest";
import { formatClock, formatDelta, formatDurationMs, formatPercent, formatTokenCount, formatUsd } from "./team-format";

describe("định dạng số liệu Đội AI / Theo dõi AI (thiếu số thì '—', không về 0)", () => {
  it("thời gian: giây, phút, giờ; null là —", () => {
    expect(formatDurationMs(null)).toBe("—");
    expect(formatDurationMs(30_800)).toBe("30,8 giây");
    expect(formatDurationMs(52_000)).toBe("52 giây");
    expect(formatDurationMs(408_000)).toBe("6,8 phút");
    expect(formatDurationMs(4_320_000)).toBe("1,2 giờ");
  });
  it("tỉ lệ %: một chữ số thập phân kiểu Việt", () => {
    expect(formatPercent(0.967)).toBe("96,7%");
    expect(formatPercent(1)).toBe("100%");
    expect(formatPercent(null)).toBe("—");
  });
  it("token: K/M; null là —", () => {
    expect(formatTokenCount(null)).toBe("—");
    expect(formatTokenCount(993_000)).toBe("993K");
    expect(formatTokenCount(4_590_000)).toBe("4,59M");
    expect(formatTokenCount(850)).toBe("850");
  });
  it("tiền quy đổi USD", () => {
    expect(formatUsd(1.96)).toBe("$1,96");
    expect(formatUsd(null)).toBe("—");
  });
  it("so kỳ trước: có dấu và hướng; null thì không hiện", () => {
    expect(formatDelta(0.085)).toEqual({ text: "+8,5%", direction: "up" });
    expect(formatDelta(-0.013)).toEqual({ text: "−1,3%", direction: "down" });
    expect(formatDelta(0)).toEqual({ text: "0%", direction: "flat" });
    expect(formatDelta(null)).toBeNull();
  });
  it("giờ phút theo giờ Việt Nam", () => {
    expect(formatClock(new Date("2026-12-22T14:48:00Z"))).toBe("21:48");
  });
});
