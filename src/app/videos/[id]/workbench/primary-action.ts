import { EDITOR_BLOCK_MESSAGE } from "@/lib/radio-editor/constants/export.constant";
import { EditorPublishKind, type EditorPublishDecision } from "@/lib/radio-editor/desk-policy";
import { RadioJobStatus } from "@/lib/radio-editor/enums/RadioJobStatus.enum";
import type { VideoPhase } from "@/lib/story-flow/enums/VideoPhase.enum";
import { OwnerActionKind } from "../enums/OwnerActionKind.enum";
import type { OwnerBox, OwnerButton } from "../video-detail";
import {
  BUSY_REASON, CHIP_BY_PHASE, CHIP_EXPORT_FAILED, CHIP_EXPORT_QUEUED, CHIP_EXPORT_RUNNING, CHIP_UNEXPORTED, EXPORT_LABEL, REVIEW_LABEL,
} from "./constants/workbench.constant";
import { PrimaryActionKind } from "./enums/PrimaryActionKind.enum";
import type { WorkbenchTone } from "./enums/WorkbenchTone.enum";

/** Dữ kiện chọn nút chính của thanh trên. */
export interface PrimaryActionInput {
  /** Có lượt xuất đang chờ hoặc đang chạy. */
  activeJob: boolean;
  /** Còn chỉnh sửa chưa nằm trong bản xuất. */
  hasExportChanges: boolean;
  /** Lý do không sửa được video (từ `radioDraftRestriction`), null khi sửa được. */
  editRestriction: string | null;
  /** Một thao tác khác của chủ kênh đang chạy. */
  busy: boolean;
  /** Quyết định duyệt/đăng của Chuyện đời, null với kênh khác. */
  decision: EditorPublishDecision | null;
  /** Hộp Việc của bạn, null khi chưa dựng được. */
  box: OwnerBox | null;
}

/** Nút chính được chọn; luôn là MỘT hoặc không có. */
export interface PrimaryAction {
  /** Loại nút. */
  kind: PrimaryActionKind;
  /** Chữ trên nút, rỗng khi không có nút. */
  label: string;
  /** Lý do nút đang khoá, null khi bấm được hoặc không có nút. */
  lockedReason: string | null;
  /** Việc duyệt/đăng khi `kind` là Review và đang mở, nếu không thì null. */
  reviewKind: EditorPublishKind | null;
  /** Nút của hộp Việc khi `kind` là Owner, nếu không thì null. */
  ownerButton: OwnerButton | null;
}

/** Chip trạng thái ở thanh trên. */
export interface WorkbenchChip {
  /** Màu theo BR-W6. */
  tone: WorkbenchTone;
  /** Chữ đi kèm màu. */
  text: string;
}

/** Dữ kiện chọn chip trạng thái. */
export interface WorkbenchChipInput {
  /** Giai đoạn của video. */
  phase: VideoPhase;
  /** Trạng thái lượt xuất gần nhất, null khi chưa có. */
  jobStatus: RadioJobStatus | null;
  /** Còn chỉnh sửa chưa nằm trong bản xuất. */
  hasExportChanges: boolean;
}

/** Không có nút chính. */
const NO_ACTION: PrimaryAction = { kind: PrimaryActionKind.None, label: "", lockedReason: null, reviewKind: null, ownerButton: null };

/**
 * Khoá nút khi một thao tác khác đang chạy mà nút chưa có lý do khoá riêng.
 *
 * @param action - Nút đã chọn.
 * @param busy - Có thao tác khác đang chạy.
 * @returns Nút gốc, hoặc bản khoá kèm lý do bận.
 */
function lockWhileBusy(action: PrimaryAction, busy: boolean): PrimaryAction {
  if (!busy || action.lockedReason !== null) return action;

  return { ...action, lockedReason: BUSY_REASON };
}

/**
 * Nút duyệt/đăng của Chuyện đời, mở khi quyết định cho phép, khoá kèm lý do khi bị chặn.
 *
 * @param decision - Quyết định duyệt/đăng của bản đang xem.
 * @returns Nút Review; nhãn là Duyệt và đăng khi chưa có việc nào được phép.
 */
function reviewAction({ kind, block }: EditorPublishDecision): PrimaryAction {
  if (kind !== null) return { kind: PrimaryActionKind.Review, label: REVIEW_LABEL[kind], lockedReason: null, reviewKind: kind, ownerButton: null };

  const reason = block === null ? null : EDITOR_BLOCK_MESSAGE[block];
  const label = REVIEW_LABEL[EditorPublishKind.Approve];

  return { kind: PrimaryActionKind.Review, label, lockedReason: reason, reviewKind: null, ownerButton: null };
}

/**
 * Nút của hộp Việc làm nút chính.
 *
 * @param ownerButton - Nút chính của hộp Việc.
 * @returns Nút Owner mang đúng chữ và lý do khoá của hộp.
 */
function ownerAction(ownerButton: OwnerButton): PrimaryAction {
  const { label, lockedReason } = ownerButton;

  return { kind: PrimaryActionKind.Owner, label, lockedReason, reviewKind: null, ownerButton };
}

/**
 * Chọn nút khi video có quyết định duyệt/đăng; nút Duyệt của hộp Việc nhường cho `reviewRadioExport`.
 *
 * @param decision - Quyết định duyệt/đăng của bản đang xem.
 * @param boxButton - Nút chính của hộp Việc, null khi không có.
 * @returns Review khi quyết định mở hoặc hộp chỉ có nút Duyệt; Owner khi hộp có việc khác; None khi không có nút.
 */
function pickForReviewableVideo(decision: EditorPublishDecision, boxButton: OwnerButton | null): PrimaryAction {
  if (decision.kind !== null) return reviewAction(decision);
  if (boxButton === null) return NO_ACTION;
  if (boxButton.kind === OwnerActionKind.Approve) return reviewAction(decision);

  return ownerAction(boxButton);
}

/**
 * Chọn MỘT nút chính cho thanh trên (BR-W4, BR-W5, D-6).
 *
 * @remarks
 * Thứ tự: lượt xuất đang chạy thì không nút; có thay đổi chưa xuất và sửa được thì Xuất video;
 * Chuyện đời dùng quyết định duyệt/đăng; kênh khác dùng nút chính của hộp Việc. Nút bị khoá vẫn trả về kèm lý do.
 * Hàm không tự tính quyền: `decision` và `box` đã là nguồn sự thật.
 *
 * @param input - Lượt xuất, thay đổi chưa xuất, hạn chế sửa, quyết định duyệt và hộp Việc.
 * @returns Nút chính, hoặc nút loại `None` khi không có việc.
 */
export function pickPrimaryAction({ activeJob, hasExportChanges, editRestriction, busy, decision, box }: PrimaryActionInput): PrimaryAction {
  if (activeJob) return NO_ACTION;

  const canExport = hasExportChanges && editRestriction === null;
  if (canExport) return lockWhileBusy({ ...NO_ACTION, kind: PrimaryActionKind.Export, label: EXPORT_LABEL }, busy);

  const boxButton = box?.primary ?? null;
  if (decision !== null) return lockWhileBusy(pickForReviewableVideo(decision, boxButton), busy);
  if (boxButton === null) return NO_ACTION;

  return lockWhileBusy(ownerAction(boxButton), busy);
}

/**
 * Chọn chip trạng thái của thanh trên; luôn có chữ (BR-W6).
 *
 * @param input - Giai đoạn video, lượt xuất gần nhất và thay đổi chưa xuất.
 * @returns Lượt xuất đang chạy thắng; lượt xuất lỗi chỉ báo khi còn thay đổi chưa xuất; kế đó là thay đổi chưa xuất, cuối cùng là giai đoạn video.
 */
export function workbenchChip({ phase, jobStatus, hasExportChanges }: WorkbenchChipInput): WorkbenchChip {
  if (jobStatus === RadioJobStatus.Queued) return CHIP_EXPORT_QUEUED;
  if (jobStatus === RadioJobStatus.Running) return CHIP_EXPORT_RUNNING;
  if (hasExportChanges && jobStatus === RadioJobStatus.Failed) return CHIP_EXPORT_FAILED;
  if (hasExportChanges) return CHIP_UNEXPORTED;

  return CHIP_BY_PHASE[phase];
}

/** Dữ kiện xét nút chính nằm ở thanh trên hay ở cột chi tiết. */
export interface PrimaryPlacementInput {
  /** Xưởng chưa có nguồn dựng nên cột chi tiết mở sẵn hộp Việc. */
  hasNoSource: boolean;
  /** Nút chính đã chọn cho thanh trên. */
  primary: PrimaryAction;
  /** Hộp Việc của bạn. */
  box: OwnerBox | null;
}

/**
 * Hộp Việc đang hiện cùng việc với thanh trên thì hộp giữ nút chính (AC-6: chỉ một nút chính).
 *
 * @param input - Cờ chưa có nguồn, nút thanh trên và hộp Việc.
 * @returns Đúng khi thanh trên phải nhường nút chính.
 */
export function isPrimaryInPane({ hasNoSource, primary, box }: PrimaryPlacementInput): boolean {
  const hasBoxButton = Boolean(box?.primary);

  return hasNoSource && hasBoxButton && primary.kind === PrimaryActionKind.Owner;
}
