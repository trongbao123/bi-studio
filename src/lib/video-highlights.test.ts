import { describe, expect, it } from "vitest";
import { MIN_AGE_FOR_WORST_MS, pickBestVideo, pickWorstVideo } from "./video-highlights";

const NOW = Date.parse("2026-12-07T00:00:00Z");
const daysAgo = (days: number) => new Date(NOW - days * 86_400_000).toISOString();

describe("pickBestVideo", () => {
  it("loại Short khỏi so sánh — video dài view thấp hơn Short vẫn thắng nếu Short bị loại", () => {
    const rows = [
      { views: 10_000, isShort: true, publishAt: daysAgo(10), tag: "short" },
      { views: 500, isShort: false, publishAt: daysAgo(10), tag: "long" },
    ];
    expect(pickBestVideo(rows)?.tag).toBe("long");
  });

  it("không loại theo tuổi — video dài mới đăng vẫn được tính nếu view cao nhất", () => {
    const rows = [
      { views: 100, isShort: false, publishAt: daysAgo(10), tag: "old" },
      { views: 999, isShort: false, publishAt: daysAgo(0), tag: "new-but-viral" },
    ];
    expect(pickBestVideo(rows)?.tag).toBe("new-but-viral");
  });

  it("chỉ toàn Short thì trả null", () => {
    expect(pickBestVideo([{ views: 1, isShort: true, publishAt: daysAgo(10) }])).toBeNull();
  });
});

describe("pickWorstVideo", () => {
  it("loại Short và video đăng chưa đủ 7 ngày khỏi vai 'yếu nhất'", () => {
    const rows = [
      { views: 0, isShort: false, publishAt: daysAgo(0.1), tag: "too-new" },
      { views: 1, isShort: false, publishAt: daysAgo(2), tag: "two-days-one-view" },
      { views: 5, isShort: true, publishAt: daysAgo(10), tag: "short" },
      { views: 20, isShort: false, publishAt: daysAgo(10), tag: "eligible" },
    ];
    expect(pickWorstVideo(rows, NOW)?.tag).toBe("eligible");
  });

  it("video đúng ranh giới tuổi (MIN_AGE_FOR_WORST_MS) vẫn được tính", () => {
    const rows = [{ views: 1, isShort: false, publishAt: new Date(NOW - MIN_AGE_FOR_WORST_MS).toISOString(), tag: "boundary" }];
    expect(pickWorstVideo(rows, NOW)?.tag).toBe("boundary");
  });

  it("AC-6: video đăng 2 ngày, 1 view bị bỏ; đủ 7 ngày vào, 6 ngày 23 giờ còn bị bỏ", () => {
    const twoDays = [{ views: 1, isShort: false, publishAt: daysAgo(2) }];
    const justUnder = [{ views: 1, isShort: false, publishAt: new Date(NOW - 7 * 86_400_000 + 3_600_000).toISOString() }];
    const exactly = [{ views: 1, isShort: false, publishAt: daysAgo(7), tag: "seven" }];

    expect(pickWorstVideo(twoDays, NOW)).toBeNull();
    expect(pickWorstVideo(justUnder, NOW)).toBeNull();
    expect(pickWorstVideo(exactly, NOW)?.tag).toBe("seven");
  });

  it("không có video nào đủ điều kiện thì trả null (không ép chọn video mới)", () => {
    const rows = [{ views: 0, isShort: false, publishAt: daysAgo(1) }];
    expect(pickWorstVideo(rows, NOW)).toBeNull();
  });
});
