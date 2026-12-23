import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MetadataHoldNotice } from "@/components/flow/metadata-hold-notice";
import { classifyVideoError } from "@/app/videos/video-error";
import { bulkPublishQuestion, confirmMetadataPublish, isMetadataHoldError, METADATA_HOLD_REASON, withoutMetadataHold } from "./metadata-hold";

const reason = `${METADATA_HOLD_REASON} — tags: thiếu`;

describe("META-GATE-HOLD lý do giữ vì metadata trong Studio", () => {
  it("AC-8 nhận ra lý do dù đứng sau lý do QC và phân loại cụ thể", () => {
    const error = `QC: held — điểm 50\n${reason}`;
    expect(isMetadataHoldError(error)).toBe(true);
    expect(classifyVideoError(error).id).toBe("metadata-hold");
    expect(classifyVideoError(reason).id).toBe("metadata-hold");
    expect(isMetadataHoldError("Metadata chưa đạt sau 2 lượt sửa: x")).toBe(false);
  });

  it("AC-6 metadata mới đạt thì bỏ đúng dòng lý do", () => {
    expect(withoutMetadataHold(`QC: held — x\n${reason}`)).toBe("QC: held — x");
    expect(withoutMetadataHold(reason)).toBeNull();
    expect(withoutMetadataHold(null)).toBeNull();
  });

  it("AC-8 cảnh báo trước khi duyệt; không có lỗi thì không hỏi", () => {
    const confirm = vi.fn(() => false);
    expect(confirmMetadataPublish(undefined, confirm)).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
    expect(confirmMetadataPublish(["tags: thiếu"], confirm)).toBe(false);
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("tags: thiếu"));
  });

  it("AC-8 lượt sửa hỏng thì lỗi thật đứng trước metadata", () => {
    const error = `Không còn clip nguồn\n${reason}`;
    expect(classifyVideoError(error)).toMatchObject({ id: "revision-failed", fix: expect.stringContaining("Không còn clip nguồn") });
  });

  it("AC-8 đăng hàng loạt nêu đúng video còn lỗi metadata", () => {
    expect(bulkPublishQuestion([3, 5], new Set([5, 9]))).toContain("#5");
    expect(bulkPublishQuestion([3, 5], new Set([5, 9]))).not.toContain("#9");
    expect(bulkPublishQuestion([3], new Set([5]))).toBe("Đăng lại 1 video?");
  });

  it("AC-8 khối cảnh báo không lặp dòng trùng", () => {
    const html = renderToStaticMarkup(createElement(MetadataHoldNotice, { issues: ["Câu quá ngắn", "Câu quá ngắn"] }));
    expect(html.match(/<li>/gu)).toHaveLength(1);
  });
});
