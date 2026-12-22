import { describe, expect, it } from "vitest";
import { mergeDailyViews, sumDailyViews } from "./daily-views";

const day = (date: string, views: number) => ({ day: date, views });

describe("mergeDailyViews", () => {
  it("AC-3: cộng lượt xem hai kênh theo ngày, ngày tăng dần", () => {
    const merged = mergeDailyViews([
      [day("2026-12-01", 10), day("2026-12-02", 20)],
      [day("2026-12-01", 1), day("2026-12-02", 2)],
    ]);

    expect(merged).toEqual([day("2026-12-01", 11), day("2026-12-02", 22)]);
  });

  it("AC-3: thiếu số của một kênh thì cả khối là null — không cộng nửa vời thành số sai", () => {
    expect(mergeDailyViews([[day("2026-12-01", 10)], null])).toBeNull();
    expect(mergeDailyViews([[day("2026-12-01", 10)], undefined])).toBeNull();
    expect(mergeDailyViews([])).toBeNull();
  });

  it("AC-3: ngày chỉ có ở một kênh vẫn được giữ", () => {
    const merged = mergeDailyViews([[day("2026-12-01", 10)], [day("2026-12-02", 5)]]);

    expect(merged).toEqual([day("2026-12-01", 10), day("2026-12-02", 5)]);
  });
});

describe("sumDailyViews", () => {
  it("AC-3: tổng các ngày; không có ngày nào thì null", () => {
    expect(sumDailyViews([day("2026-12-01", 10), day("2026-12-02", 5)])).toBe(15);
    expect(sumDailyViews([])).toBeNull();
    expect(sumDailyViews(null)).toBeNull();
  });
});
