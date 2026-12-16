import { describe, expect, it } from "vitest";
import {
  EditorPublishKind, editorPublishDecision, initialSegmentIndex, pendingLegacyOps, requestedExportMismatch,
  type EditorPublishFacts,
} from "./desk-policy";

const base: EditorPublishFacts = {
  status: "ready", uploadStatus: "none", youtubeVideoId: null, error: null, currentAssetId: 81,
  hasExportChanges: false, activeJob: false, legacyDraftOps: 0, approvalPending: false,
};

describe("editorPublishDecision", () => {
  it("AC-6 ready không có chặn nào -> đăng đúng bản đang xem", () => {
    expect(editorPublishDecision(base)).toEqual({ kind: EditorPublishKind.Publish, reason: null });
    expect(editorPublishDecision({ ...base, uploadStatus: "failed" }).kind).toBe(EditorPublishKind.Publish);
  });

  it.each(["awaiting_approval", "held"] as const)("AC-6 %s (bản xuất từ Xưởng phim) -> duyệt", (status) => {
    expect(editorPublishDecision({ ...base, status, approvalPending: true })).toEqual({ kind: EditorPublishKind.Approve, reason: null });
  });

  it("AC-6 bản ready nhưng còn cờ chờ duyệt của editor không đi đường đăng thẳng", () => {
    const decision = editorPublishDecision({ ...base, approvalPending: true });
    expect(decision.kind).toBeNull();
    expect(decision.reason).toContain("chờ chủ kênh duyệt");
  });

  it.each([
    ["đã đăng", { youtubeVideoId: "abc" }, "đã đăng"],
    ["trạng thái published", { status: "published" as const }, "đã đăng"],
    ["đang tải lên", { uploadStatus: "uploading" as const }, "đang tải lên"],
    ["đang chờ đăng theo lịch", { uploadStatus: "scheduled" as const }, "chờ đăng"],
    ["chưa có bản xuất", { currentAssetId: null }, "chưa có bản xuất"],
    ["đang xuất video", { activeJob: true }, "đang xuất"],
    ["còn chỉnh sửa chưa xuất", { hasExportChanges: true }, "Xuất video"],
    ["còn nháp màn cũ", { legacyDraftOps: 2 }, "màn cũ"],
    ["đang dựng", { status: "rendering" as const }, "chưa ở bước duyệt"],
    ["thất bại không ở hàng chờ duyệt", { status: "failed" as const, error: "render lỗi" }, "chưa ở bước duyệt"],
  ])("AC-6 chặn khi %s", (_name, patch, text) => {
    const decision = editorPublishDecision({ ...base, ...patch });
    expect(decision.kind).toBeNull();
    expect(decision.reason?.toLowerCase()).toContain(text.toLowerCase());
  });

  it("AC-6 nhánh duyệt cũng bị chặn bởi job, chỉnh sửa chưa xuất và nháp cũ", () => {
    const held = { ...base, status: "held" as const, approvalPending: true };
    expect(editorPublishDecision({ ...held, activeJob: true }).kind).toBeNull();
    expect(editorPublishDecision({ ...held, hasExportChanges: true }).kind).toBeNull();
    expect(editorPublishDecision({ ...held, legacyDraftOps: 1 }).kind).toBeNull();
  });
});

describe("pendingLegacyOps", () => {
  it("AC-7 chỉ tính nháp cùng asset hiện tại và còn ops", () => {
    expect(pendingLegacyOps({ draft: { sourceAssetId: 81, ops: [{}, {}] }, assetId: 81 })).toBe(2);
    expect(pendingLegacyOps({ draft: { sourceAssetId: 80, ops: [{}] }, assetId: 81 })).toBe(0);
    expect(pendingLegacyOps({ draft: { sourceAssetId: 81, ops: [] }, assetId: 81 })).toBe(0);
    expect(pendingLegacyOps({ draft: null, assetId: 81 })).toBe(0);
    expect(pendingLegacyOps({ draft: { sourceAssetId: 81, ops: [{}] }, assetId: undefined })).toBe(0);
  });
});

describe("requestedExportMismatch", () => {
  it("AC-4 chỉ lệch khi có yêu cầu và khác bản hiện tại", () => {
    expect(requestedExportMismatch({ requested: undefined, currentAssetId: 81 })).toBe(false);
    expect(requestedExportMismatch({ requested: "81", currentAssetId: 81 })).toBe(false);
    expect(requestedExportMismatch({ requested: "80", currentAssetId: 81 })).toBe(true);
    expect(requestedExportMismatch({ requested: "81", currentAssetId: null })).toBe(true);
  });
});

describe("initialSegmentIndex", () => {
  const segments = [{ index: 0, originalShot: { shotId: "a" } }, { index: 1, originalShot: { shotId: "b" } }, { index: 2 }];
  it("AC-4 chọn đoạn của shot hợp lệ khi asset khớp", () => {
    expect(initialSegmentIndex({ segments, shot: "b", assetConfirmed: true })).toBe(1);
  });
  it("AC-4 bỏ qua shot lạ, shot khi chưa xác nhận asset, hay không có shot", () => {
    expect(initialSegmentIndex({ segments, shot: "zzz", assetConfirmed: true })).toBeUndefined();
    expect(initialSegmentIndex({ segments, shot: "b", assetConfirmed: false })).toBeUndefined();
    expect(initialSegmentIndex({ segments, shot: undefined, assetConfirmed: true })).toBeUndefined();
  });
});
