import { describe, expect, it } from "vitest";
import {
  EditorPublishBlock, EditorPublishKind, editorPublishDecision, editorPublishFactsOf, initialSegmentIndex, pendingLegacyOps, requestedExportMismatch,
  type EditorPublishFacts,
} from "./desk-policy";

const base: EditorPublishFacts = {
  status: "ready", uploadStatus: "none", youtubeVideoId: null, error: null, currentAssetId: 81,
  hasExportChanges: false, activeJob: false, legacyDraftOps: 0, approvalPending: false,
  qcPassed: true, slimRewriting: false, elderHeld: false,
};

describe("editorPublishDecision", () => {
  it("AC-6 ready không có chặn nào -> đăng đúng bản đang xem", () => {
    expect(editorPublishDecision(base)).toEqual({ kind: EditorPublishKind.Publish, block: null });
    expect(editorPublishDecision({ ...base, uploadStatus: "failed" }).kind).toBe(EditorPublishKind.Publish);
  });

  it.each(["awaiting_approval", "held"] as const)("AC-6 %s (bản xuất từ Xưởng phim) -> duyệt", (status) => {
    expect(editorPublishDecision({ ...base, status, approvalPending: true })).toEqual({ kind: EditorPublishKind.Approve, block: null });
  });

  it.each([
    ["đã đăng", { youtubeVideoId: "abc" }, EditorPublishBlock.Published],
    ["trạng thái published", { status: "published" as const }, EditorPublishBlock.Published],
    ["đang tải lên", { uploadStatus: "uploading" as const }, EditorPublishBlock.Uploading],
    ["đang chờ đăng theo lịch", { uploadStatus: "scheduled" as const }, EditorPublishBlock.Scheduled],
    ["chưa có bản xuất", { currentAssetId: null }, EditorPublishBlock.NoExport],
    ["đang xuất video", { activeJob: true }, EditorPublishBlock.Exporting],
    ["còn chỉnh sửa chưa xuất", { hasExportChanges: true }, EditorPublishBlock.Unexported],
    ["còn nháp màn cũ", { legacyDraftOps: 2 }, EditorPublishBlock.LegacyDraft],
    ["đang dựng", { status: "rendering" as const }, EditorPublishBlock.NotReviewable],
    ["thất bại không ở hàng chờ duyệt", { status: "failed" as const, error: "render lỗi" }, EditorPublishBlock.NotReviewable],
    ["bản ready còn cờ chờ duyệt của editor", { approvalPending: true }, EditorPublishBlock.ApprovalPending],
    ["QC chưa đạt", { qcPassed: false }, EditorPublishBlock.QcNotPassed],
    ["đang giữ viết lại", { slimRewriting: true }, EditorPublishBlock.SlimRewriting],
    ["đang giữ ở luồng người lớn tuổi", { elderHeld: true }, EditorPublishBlock.ElderHold],
  ])("AC-6 chặn khi %s", (_name, patch, block) => {
    expect(editorPublishDecision({ ...base, ...patch })).toEqual({ kind: null, block });
  });

  it("AC-6 nhánh duyệt cũng bị chặn bởi job, chỉnh sửa chưa xuất và nháp cũ", () => {
    const held = { ...base, status: "held" as const, approvalPending: true };
    expect(editorPublishDecision({ ...held, activeJob: true }).block).toBe(EditorPublishBlock.Exporting);
    expect(editorPublishDecision({ ...held, hasExportChanges: true }).block).toBe(EditorPublishBlock.Unexported);
    expect(editorPublishDecision({ ...held, legacyDraftOps: 1 }).block).toBe(EditorPublishBlock.LegacyDraft);
  });

  it("AC-6 chặn viết lại/QC chỉ áp cho đường đăng; đường duyệt có kiểm QC riêng ở approveVideo", () => {
    const held = { ...base, status: "held" as const, qcPassed: false, slimRewriting: true, elderHeld: true };
    expect(editorPublishDecision(held).kind).toBe(EditorPublishKind.Approve);
  });
});

describe("editorPublishFactsOf", () => {
  it("AC-6 ghép bản ghi kho với tình trạng bản đang xem", () => {
    const record = { ...base, assets: { "long.mp4": 81 } };
    expect(editorPublishFactsOf({ desk: record, currentAssetId: 81, hasExportChanges: true, activeJob: true })).toEqual({ ...base, currentAssetId: 81, hasExportChanges: true, activeJob: true });
  });
});

describe("pendingLegacyOps", () => {
  it("AC-7 chỉ tính nháp cùng asset hiện tại và còn ops", () => {
    expect(pendingLegacyOps({ draft: { sourceAssetId: 81, ops: [{}, {}] }, assetId: 81 })).toBe(2);
    expect(pendingLegacyOps({ draft: { sourceAssetId: 80, ops: [{}] }, assetId: 81 })).toBe(0);
    expect(pendingLegacyOps({ draft: { sourceAssetId: 81, ops: [] }, assetId: 81 })).toBe(0);
    expect(pendingLegacyOps({ draft: null, assetId: 81 })).toBe(0);
    expect(pendingLegacyOps({ draft: { sourceAssetId: 81, ops: [{}] }, assetId: null })).toBe(0);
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
