import { describe, expect, it } from "vitest";
import { reviewLabelOf, savedLabelOf, workbenchSubtitle } from "./build-detail-view";

describe("savedLabelOf", () => {
  it("AC-7 giờ lưu theo giờ Việt Nam, có giây", () => {
    expect(savedLabelOf([{ createdAt: "2026-12-21T03:24:30.000Z" }])).toBe("Đã lưu 10:24:30");
  });

  it("chưa có bản lưu nào -> nói rõ; kênh khác không có lịch sử -> null", () => {
    expect(savedLabelOf([])).toBe("Chưa có bản lưu mới");
    expect(savedLabelOf(null)).toBeNull();
  });

  it("mốc giờ hỏng -> coi như chưa có bản lưu", () => {
    expect(savedLabelOf([{ createdAt: "không phải ngày" }])).toBe("Chưa có bản lưu mới");
  });
});

describe("workbenchSubtitle", () => {
  it("AC-7 kênh · chương · mã video · bản lưu", () => {
    const text = workbenchSubtitle({ channel: "Chuyện đời", chapterNo: 14, videoId: 10142, savedLabel: "Đã lưu 10:24:30" });

    expect(text).toBe("Chuyện đời · Chương 14 · #10142 · Đã lưu 10:24:30");
  });

  it("không có nhãn lưu thì bỏ đoạn cuối", () => {
    expect(workbenchSubtitle({ channel: "Sử Ký", chapterNo: 3, videoId: 9, savedLabel: null })).toBe("Sử Ký · Chương 3 · #9");
  });
});

describe("reviewLabelOf", () => {
  it("AC-7 Đã soát khi QC soát đúng bản đang xem, ngược lại Chưa soát", () => {
    expect(reviewLabelOf({ reviewedAssetId: 81, currentAssetId: 81 })).toBe("Đã soát");
    expect(reviewLabelOf({ reviewedAssetId: 80, currentAssetId: 81 })).toBe("Chưa soát");
    expect(reviewLabelOf({ reviewedAssetId: undefined, currentAssetId: 81 })).toBe("Chưa soát");
    expect(reviewLabelOf({ reviewedAssetId: undefined, currentAssetId: null })).toBe("Chưa soát");
  });

  it("không có editor -> không chip", () => {
    expect(reviewLabelOf(null)).toBeNull();
  });
});
