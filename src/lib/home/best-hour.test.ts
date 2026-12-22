import { describe, expect, it } from "vitest";
import { bestPublishHour, type EarlyViewSample } from "./best-hour";

const sample = (iso: string, views: number): EarlyViewSample => ({ publishedAt: new Date(iso), views });

describe("bestPublishHour", () => {
  it("AC-16: chọn khung có trung vị lượt xem 2 ngày đầu cao nhất, giờ theo VN", () => {
    const at19 = [sample("2026-12-01T12:00:00Z", 900), sample("2026-12-02T12:00:00Z", 1100), sample("2026-12-03T12:00:00Z", 1000)];
    const at15 = [sample("2026-12-01T08:00:00Z", 300), sample("2026-12-02T08:00:00Z", 500)];

    expect(bestPublishHour([...at19, ...at15])).toEqual({ time: "19:00", videos: 3, medianViews: 1000 });
  });

  it("AC-16: trung vị chống đỉnh lẻ — một video viral không kéo khung lên", () => {
    const spiky = [sample("2026-12-01T12:00:00Z", 100), sample("2026-12-02T12:00:00Z", 120), sample("2026-12-03T12:00:00Z", 90000)];
    const steady = [sample("2026-12-01T08:00:00Z", 400), sample("2026-12-02T08:00:00Z", 420), sample("2026-12-03T08:00:00Z", 410)];

    expect(bestPublishHour([...spiky, ...steady])?.time).toBe("15:00");
  });

  it("AC-16: khung chỉ có 1 video bị bỏ", () => {
    const enough = [sample("2026-12-01T12:00:00Z", 500), sample("2026-12-02T12:00:00Z", 600)];
    const lonely = [sample("2026-12-01T08:00:00Z", 99999)];
    const other = [sample("2026-12-01T03:00:00Z", 100), sample("2026-12-02T03:00:00Z", 120)];

    expect(bestPublishHour([...enough, ...lonely, ...other])?.time).toBe("19:00");
  });

  it("AC-16: chưa đủ 2 khung hợp lệ thì ẩn (null)", () => {
    const onlyOne = [sample("2026-12-01T12:00:00Z", 500), sample("2026-12-02T12:00:00Z", 600)];

    expect(bestPublishHour(onlyOne)).toBeNull();
    expect(bestPublishHour([])).toBeNull();
  });

  it("AC-16: hai khung bằng nhau thì lấy khung sớm hơn trong ngày", () => {
    const a = [sample("2026-12-01T12:00:00Z", 500), sample("2026-12-02T12:00:00Z", 500)];
    const b = [sample("2026-12-01T08:00:00Z", 500), sample("2026-12-02T08:00:00Z", 500)];

    expect(bestPublishHour([...a, ...b])?.time).toBe("15:00");
  });
});
