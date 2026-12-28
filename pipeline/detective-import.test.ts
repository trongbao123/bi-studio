import { describe, expect, it } from "vitest";
import { canOwnerApprove } from "@/lib/video-review";
import { passesPublicationReview } from "@/lib/crew/publish-evidence";
import { detectiveVideoRow, parseDetectiveManifest, pickDetectiveAssets } from "./detective-import";

const manifest = {
  release: "ve2d-sherlock-1", title: "Người chị chết trong phòng khóa kín", outline: "Hai vụ", content: "Lời kể",
  description: "Mô tả. Nhạc: Kevin MacLeod (CC BY 4.0).", tags: ["truyện trinh thám"], durationSec: 3769,
};
const listed = [{ id: 11, name: "video.mp4" }, { id: 12, name: "thumbnail.jpg" }, { id: 13, name: "tieng.m4a" }];

describe("parseDetectiveManifest", () => {
  it("nhận bộ mô tả đủ trường", () => {
    expect(parseDetectiveManifest(manifest)).toEqual(manifest);
  });

  it("chặn video dưới 1 tiếng", () => {
    expect(() => parseDetectiveManifest({ ...manifest, durationSec: 3599 })).toThrow(/1 tiếng/);
  });

  it("chặn mô tả thiếu ghi công nhạc", () => {
    expect(() => parseDetectiveManifest({ ...manifest, description: "Mô tả" })).toThrow(/ghi công/);
  });

  it("chặn tiêu đề quá 100 ký tự của YouTube", () => {
    expect(() => parseDetectiveManifest({ ...manifest, title: "a".repeat(101) })).toThrow();
  });
});

describe("pickDetectiveAssets", () => {
  it("đổi video.mp4 thành bản dài, giữ ảnh bìa, bỏ file trung gian", () => {
    expect(pickDetectiveAssets(listed)).toEqual({ "long.mp4": 11, "thumbnail.jpg": 12 });
  });

  it("AC-4: thiếu video hoặc ảnh bìa thì báo lỗi trước khi ghi", () => {
    expect(() => pickDetectiveAssets(listed.slice(1))).toThrow(/video\.mp4/);
    expect(() => pickDetectiveAssets([listed[0]])).toThrow(/thumbnail\.jpg/);
  });
});

describe("detectiveVideoRow", () => {
  const row = detectiveVideoRow({ manifest, assets: { "long.mp4": 11, "thumbnail.jpg": 12 }, chapterId: 9 });

  it("AC-3: vào hàng chờ duyệt, chủ kênh duyệt được, máy không tự đăng được", () => {
    const review = { qc: row.qc, assetId: 11, passScore: 80 };
    expect(row.status).toBe("awaiting_approval");
    expect(canOwnerApprove({ status: row.status, uploadStatus: "none", error: null, youtubeVideoId: null })).toBe(true);
    expect(passesPublicationReview({ ...review, humanApproval: true })).toBe(true);
    expect(passesPublicationReview(review)).toBe(false);
  });

  it("QC gắn đúng bản xuất, không bịa điểm AI", () => {
    expect(row.qc).toMatchObject({ machinePass: true, sourceAssetId: 11, score: null, aiCoverage: 0, aiUnavailable: "disabled" });
    expect(row).toMatchObject({ chapterId: 9, durationSec: 3769, meta: { title: manifest.title, shortTitle: "" } });
  });
});
