import { describe, expect, it } from "vitest";
import { rewriteLockReleaseVerdict } from "./rewrite-lock";

const finished = { content: "Truyện đã viết", chapterStatus: "draft", writerBusy: false, pendingCleanup: false } as const;

describe("rewriteLockReleaseVerdict — chỉ bỏ khoá khi chương ĐÃ viết xong (status draft)", () => {
  it("draft, có nội dung, không lượt nào chạy → bỏ khoá được", () => {
    expect(rewriteLockReleaseVerdict(finished)).toEqual({ allowed: true });
  });

  it("chương còn outline (đang viết hoặc runner chết giữa chừng) → từ chối, dù đã có nội dung", () => {
    expect(rewriteLockReleaseVerdict({ ...finished, chapterStatus: "outline" })).toEqual({
      allowed: false,
      reason: "Truyện đang viết dở — chờ viết xong, hoặc chạy lại Viết lại truyện.",
    });
  });

  it("có lượt viết đang chạy → thông báo đang chạy, không phải 'viết dở'", () => {
    expect(rewriteLockReleaseVerdict({ ...finished, writerBusy: true })).toEqual({ allowed: false, reason: "Đang có lượt viết/chấm kịch bản của chương này — chờ xong rồi bỏ khoá." });
  });

  it("chương trống → từ chối", () => {
    expect(rewriteLockReleaseVerdict({ ...finished, content: "  \n" })).toMatchObject({ allowed: false });
  });

  it("có lượt writer/critic đang chạy → từ chối", () => {
    expect(rewriteLockReleaseVerdict({ ...finished, writerBusy: true })).toMatchObject({ allowed: false });
  });

  it("còn cờ dọn ảnh cũ → từ chối, chỉ đường bấm Dọn ảnh cũ", () => {
    expect(rewriteLockReleaseVerdict({ ...finished, pendingCleanup: true })).toEqual({
      allowed: false,
      reason: "Chưa xoá xong ảnh truyện cũ — bấm Dọn ảnh cũ.",
    });
  });
});
