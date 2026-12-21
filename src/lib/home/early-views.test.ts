import { describe, expect, it } from "vitest";
import { earlyViewsWindow, isEarlyViewsDue } from "./early-views";

describe("earlyViewsWindow", () => {
  it("AC-22: hai ngày lịch đầu theo giờ VN — đăng 19:00 VN ngày 19/12 thì khoảng 19/12–20/12", () => {
    expect(earlyViewsWindow(new Date("2026-12-19T12:00:00Z"))).toEqual({ startDate: "2026-12-19", endDate: "2026-12-20" });
  });

  it("AC-22: đăng 23:30 VN vẫn tính ngày VN, không lệch sang ngày UTC", () => {
    expect(earlyViewsWindow(new Date("2026-12-19T16:30:00Z"))).toEqual({ startDate: "2026-12-19", endDate: "2026-12-20" });
  });

  it("AC-22: đăng 00:30 VN (17:30Z hôm trước) thuộc ngày VN kế tiếp", () => {
    expect(earlyViewsWindow(new Date("2026-12-19T17:30:00Z"))).toEqual({ startDate: "2026-12-20", endDate: "2026-12-21" });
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
