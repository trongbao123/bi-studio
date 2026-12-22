import { describe, expect, it } from "vitest";
import { EDITOR_BLOCK_MESSAGE } from "@/lib/radio-editor/constants/export.constant";
import { EditorPublishBlock, EditorPublishKind, type EditorPublishDecision } from "@/lib/radio-editor/desk-policy";
import { RadioJobStatus } from "@/lib/radio-editor/enums/RadioJobStatus.enum";
import { VideoPhase } from "@/lib/story-flow/enums/VideoPhase.enum";
import { OwnerActionKind } from "../enums/OwnerActionKind.enum";
import { OwnerTone } from "../enums/OwnerTone.enum";
import type { OwnerBox, OwnerButton } from "../video-detail";
import { PrimaryActionKind } from "./enums/PrimaryActionKind.enum";
import { WorkbenchTone } from "./enums/WorkbenchTone.enum";
import { pickPrimaryAction, workbenchChip, type PrimaryActionInput } from "./primary-action";

/** Nút Duyệt của hộp Việc khi video đang chờ chủ kênh. */
const APPROVE_BUTTON: OwnerButton = { kind: OwnerActionKind.Approve, label: "Duyệt và đăng", href: null, lockedReason: null };

/** Hộp Việc tối thiểu với nút chính cho trước. */
function ownerBox(primary: OwnerButton | null): OwnerBox {
  return { tone: OwnerTone.Waiting, badge: "Đến lượt bạn", heading: "Việc của bạn", body: "", primary, secondary: null, canReturn: false };
}

/** Quyết định duyệt/đăng cho trước. */
function decisionOf(kind: EditorPublishKind | null, block: EditorPublishBlock | null): EditorPublishDecision {
  return { kind, block };
}

/** Đầu vào nền: không việc nào, sửa được, không bận. */
function input(overrides: Partial<PrimaryActionInput>): PrimaryActionInput {
  return { activeJob: false, hasExportChanges: false, editRestriction: null, busy: false, decision: null, box: null, ...overrides };
}

describe("pickPrimaryAction (BR-W4, BR-W5)", () => {
  it("AC-25 (1) job xuất đang chạy -> không nút chính dù mọi điều kiện khác đều mở", () => {
    const approve = decisionOf(EditorPublishKind.Approve, null);
    const action = pickPrimaryAction(input({ activeJob: true, hasExportChanges: true, decision: approve }));

    expect(action.kind).toBe(PrimaryActionKind.None);
  });

  it("AC-25 (2) có thay đổi chưa xuất và sửa được -> Xuất video", () => {
    const blocked = decisionOf(null, EditorPublishBlock.Unexported);
    const action = pickPrimaryAction(input({ hasExportChanges: true, decision: blocked }));

    expect(action).toMatchObject({ kind: PrimaryActionKind.Export, label: "Xuất video", lockedReason: null });
  });

  it("đang gửi lệnh (busy) -> nút vẫn là Xuất video nhưng khoá kèm lý do", () => {
    const action = pickPrimaryAction(input({ hasExportChanges: true, busy: true }));

    expect(action.kind).toBe(PrimaryActionKind.Export);
    expect(action.lockedReason).not.toBeNull();
  });

  it("BR-W5 có thay đổi chưa xuất nhưng không sửa được -> Duyệt khoá với lý do Unexported", () => {
    const blocked = decisionOf(null, EditorPublishBlock.Unexported);
    const restriction = "Video thiếu timeline khớp bản xuất.";
    const action = pickPrimaryAction(input({ hasExportChanges: true, editRestriction: restriction, decision: blocked, box: ownerBox(APPROVE_BUTTON) }));

    expect(action).toMatchObject({ kind: PrimaryActionKind.Review, label: "Duyệt và đăng", lockedReason: EDITOR_BLOCK_MESSAGE[EditorPublishBlock.Unexported] });
  });

  it("AC-28 (3) quyết định Approve -> Duyệt và đăng, mở", () => {
    const action = pickPrimaryAction(input({ decision: decisionOf(EditorPublishKind.Approve, null) }));

    expect(action).toMatchObject({ kind: PrimaryActionKind.Review, label: "Duyệt và đăng", reviewKind: EditorPublishKind.Approve, lockedReason: null });
  });

  it("D-6 quyết định Publish -> Đăng bản đã dựng", () => {
    const action = pickPrimaryAction(input({ decision: decisionOf(EditorPublishKind.Publish, null) }));

    expect(action).toMatchObject({ kind: PrimaryActionKind.Review, label: "Đăng bản đã dựng", reviewKind: EditorPublishKind.Publish });
  });

  it("D-6 hộp Việc có nút Duyệt mà quyết định bị khoá -> Duyệt khoá kèm đúng lý do, không dùng approveVideo", () => {
    const action = pickPrimaryAction(input({ decision: decisionOf(null, EditorPublishBlock.QcNotPassed), box: ownerBox(APPROVE_BUTTON) }));

    expect(action).toMatchObject({ kind: PrimaryActionKind.Review, lockedReason: EDITOR_BLOCK_MESSAGE[EditorPublishBlock.QcNotPassed] });
    expect(action.ownerButton).toBeNull();
  });

  it("(3) quyết định bị khoá vì chưa duyệt được mà hộp Việc có Dựng lại -> nút Dựng lại, khoá theo hộp", () => {
    const rerender: OwnerButton = { kind: OwnerActionKind.Rerender, label: "Dựng lại", href: null, lockedReason: "Đăng nhập lại trước." };
    const action = pickPrimaryAction(input({ decision: decisionOf(null, EditorPublishBlock.NotReviewable), box: ownerBox(rerender) }));

    expect(action).toMatchObject({ kind: PrimaryActionKind.Owner, label: "Dựng lại", lockedReason: "Đăng nhập lại trước.", ownerButton: rerender });
  });

  it("(3) kênh khác không có decision: nút liên kết của hộp Việc -> Owner", () => {
    const link: OwnerButton = { kind: OwnerActionKind.Link, label: "Mở YouTube", href: "https://youtu.be/x", lockedReason: null };
    const action = pickPrimaryAction(input({ box: ownerBox(link) }));

    expect(action).toMatchObject({ kind: PrimaryActionKind.Owner, label: "Mở YouTube", lockedReason: null, ownerButton: link });
  });

  it("(4) không có việc -> không nút chính, không khoá", () => {
    expect(pickPrimaryAction(input({}))).toMatchObject({ kind: PrimaryActionKind.None, lockedReason: null });
    expect(pickPrimaryAction(input({ box: ownerBox(null), decision: decisionOf(null, EditorPublishBlock.NoExport) }))).toMatchObject({ kind: PrimaryActionKind.None });
  });

  it("edge 12 đã đăng: quyết định khoá Published, hộp Việc không có nút -> không nút chính", () => {
    const action = pickPrimaryAction(input({ decision: decisionOf(null, EditorPublishBlock.Published), box: ownerBox(null) }));

    expect(action.kind).toBe(PrimaryActionKind.None);
  });
});

describe("workbenchChip (BR-W6)", () => {
  it("job xuất Queued/Running -> xanh, có chữ", () => {
    expect(workbenchChip({ phase: VideoPhase.Review, jobStatus: RadioJobStatus.Queued, hasExportChanges: true }))
      .toEqual({ tone: WorkbenchTone.Run, text: "Đang chờ runner" });
    expect(workbenchChip({ phase: VideoPhase.Review, jobStatus: RadioJobStatus.Running, hasExportChanges: true }))
      .toEqual({ tone: WorkbenchTone.Run, text: "Đang xuất video" });
  });

  it("AC-25 có thay đổi chưa xuất -> cam", () => {
    expect(workbenchChip({ phase: VideoPhase.Review, jobStatus: null, hasExportChanges: true }))
      .toEqual({ tone: WorkbenchTone.Warn, text: "Có thay đổi chưa xuất" });
  });

  it("AC-7 chip theo giai đoạn video", () => {
    const base = { jobStatus: null, hasExportChanges: false };
    expect(workbenchChip({ ...base, phase: VideoPhase.Rendering })).toEqual({ tone: WorkbenchTone.Run, text: "Đang dựng" });
    expect(workbenchChip({ ...base, phase: VideoPhase.Failed })).toEqual({ tone: WorkbenchTone.Bad, text: "Lỗi dựng" });
    expect(workbenchChip({ ...base, phase: VideoPhase.Review })).toEqual({ tone: WorkbenchTone.Warn, text: "Chờ duyệt" });
    expect(workbenchChip({ ...base, phase: VideoPhase.Scheduled })).toEqual({ tone: WorkbenchTone.Done, text: "Đã duyệt, chờ đăng" });
    expect(workbenchChip({ ...base, phase: VideoPhase.Published })).toEqual({ tone: WorkbenchTone.Done, text: "Đã đăng" });
  });

  it("lượt xuất lỗi -> đỏ kèm chữ", () => {
    expect(workbenchChip({ phase: VideoPhase.Review, jobStatus: RadioJobStatus.Failed, hasExportChanges: true }))
      .toEqual({ tone: WorkbenchTone.Bad, text: "Xuất video lỗi" });
  });
});
