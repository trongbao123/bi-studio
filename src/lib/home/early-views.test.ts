import { describe, expect, it } from "vitest";
import { earlyViewsWindow, isEarlyViewsDue } from "./early-views";

describe("earlyViewsWindow", () => {
  it("AC-22: Analytics tính ngày theo giờ Pacific — đăng 19:00 VN 19/12 (04:00 PST) thì 19/12–20/12", () => {
    expect(earlyViewsWindow(new Date("2026-12-19T12:00:00Z"))).toEqual({ startDate: "2026-12-19", endDate: "2026-12-20" });
  });

  it("AC-22: đăng 00:30 VN 20/12 (09:30 PST 19/12) vẫn thuộc ngày Pacific 19/12", () => {
    expect(earlyViewsWindow(new Date("2026-12-19T17:30:00Z"))).toEqual({ startDate: "2026-12-19", endDate: "2026-12-20" });
  });

  it("AC-22: 09:00Z 20/12 là 01:00 PST 20/12 nên sang ngày Pacific 20/12", () => {
    expect(earlyViewsWindow(new Date("2026-12-20T09:00:00Z"))).toEqual({ startDate: "2026-12-20", endDate: "2026-12-21" });
  });
});

describe("isEarlyViewsDue", () => {
  const published = new Date("2026-12-19T12:00:00Z");
  const threeDaysMs = 3 * 86_400_000;

  it("AC-22: đủ hạn khi đã đăng tròn 3 ngày (chừa độ trễ số liệu Analytics)", () => {
    expect(isEarlyViewsDue(published, new Date(published.getTime() + threeDaysMs - 1))).toBe(false);
    expect(isEarlyViewsDue(published, new Date(published.getTime() + threeDaysMs))).toBe(true);
  });
});
