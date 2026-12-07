import { describe, expect, it } from "vitest";
import { clipsAwaitingLinkComment, longVideoLinkComment, skipsParentReview } from "./companion-legacy";

const companion = { youtubeId: "abc", legacyPublic: true };
const publicParent = { youtubeVideoId: "abc", meta: { yt: { thumb: null, privacy: "public" } } };

describe("skipsParentReview", () => {
  it("video cũ công khai có cờ → bỏ cổng QC bản dài", () => {
    expect(skipsParentReview(companion, publicParent)).toBe(true);
  });
  it("video mới (không cờ) → vẫn qua cổng QC", () => {
    expect(skipsParentReview({ youtubeId: "abc" }, publicParent)).toBe(false);
    expect(skipsParentReview({ youtubeId: "abc", legacyPublic: false }, publicParent)).toBe(false);
  });
  it("có cờ nhưng chưa công khai / thiếu trường / lệch id → vẫn qua cổng QC", () => {
    expect(skipsParentReview(companion, { ...publicParent, meta: { yt: { thumb: null, privacy: "private" } } })).toBe(false);
    expect(skipsParentReview(companion, { ...publicParent, meta: null })).toBe(false);
    expect(skipsParentReview(companion, { youtubeVideoId: null, meta: publicParent.meta })).toBe(false);
    expect(skipsParentReview(companion, { ...publicParent, youtubeVideoId: "other" })).toBe(false);
  });
});

describe("clipsAwaitingLinkComment", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  const clips = [
    { start: 0, end: 30, title: "a", cues: [], status: "published" as const, youtubeId: "s1", publishAt: "2026-12-10T10:00:00Z" },
    { start: 0, end: 30, title: "b", cues: [], status: "published" as const, youtubeId: "s2", publishAt: "2026-12-11T10:00:00Z" },
    { start: 0, end: 30, title: "c", cues: [], status: "published" as const, youtubeId: "s3", publishAt: "2026-12-10T09:00:00Z", commentedAt: "x" },
    { start: 0, end: 30, title: "d", cues: [], status: "queued" as const },
  ];
  it("chỉ lấy Short đã tới giờ, chưa bình luận", () => {
    const found = clipsAwaitingLinkComment({ ...companion, sourceAssetId: 1, status: "published", clips }, now);
    expect(found.map(({ index }) => index)).toEqual([0]);
  });
  it("video mới không bị bình luận", () => {
    expect(clipsAwaitingLinkComment({ youtubeId: "abc", sourceAssetId: 1, status: "published", clips }, now)).toEqual([]);
  });
  it("nội dung bình luận chứa link bản dài", () => {
    expect(longVideoLinkComment("abc")).toBe("Nghe trọn câu chuyện ở đây 👉 https://youtu.be/abc");
  });
});
