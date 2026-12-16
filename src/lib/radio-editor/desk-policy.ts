import type { Video } from "@/db/schema";
import { canOwnerApprove } from "@/lib/video-review";
import { EDITOR_UPLOAD_STATUS, EDITOR_VIDEO_STATUS } from "./constants/export.constant";
import type { EditorDeskRecord } from "./desk";
import { EditorPublishBlock } from "./enums/EditorPublishBlock.enum";
import { EditorPublishKind } from "./enums/EditorPublishKind.enum";
import type { RadioEditorSegment } from "./types";

export { EditorPublishBlock, EditorPublishKind };

/** Sự kiện nghiệp vụ quyết định chủ kênh được duyệt hay đăng bản đang xem. */
export interface EditorPublishFacts {
  /** Trạng thái video trong kho. */
  status: Video["status"];
  /** Trạng thái tải lên YouTube. */
  uploadStatus: Video["uploadStatus"];
  /** ID video trên YouTube, null khi chưa đăng. */
  youtubeVideoId: string | null;
  /** Lỗi gần nhất của video. */
  error: string | null;
  /** Bản dài đang xem, null khi chưa có. */
  currentAssetId: number | null;
  /** Còn chỉnh sửa chưa nằm trong bản xuất. */
  hasExportChanges: boolean;
  /** Có lượt xuất đang chờ hoặc đang chạy. */
  activeJob: boolean;
  /** Số thao tác nháp ở màn cũ cho đúng bản xuất này. */
  legacyDraftOps: number;
  /** Bản xuất còn cờ chờ chủ kênh duyệt của Xưởng phim. */
  approvalPending: boolean;
  /** QC đủ điều kiện đăng cho đúng bản đang xem. */
  qcPassed: boolean;
  /** Video đang giữ để viết lại. */
  slimRewriting: boolean;
  /** Chương hoặc bản gộp bị giữ ở luồng viết lại cho người lớn tuổi. */
  elderHeld: boolean;
}

/** Kết quả quyết định: việc làm được, hoặc lý do bị khoá. */
export interface EditorPublishDecision {
  /** Việc cho phép, null khi bị khoá. */
  kind: EditorPublishKind | null;
  /** Lý do bị khoá, null khi cho phép. */
  block: EditorPublishBlock | null;
}

/** Trạng thái đọc từ kho cộng tình trạng bản đang xem và job xuất. */
interface FactsSource {
  /** Bản ghi trạng thái xuất bản đọc từ kho. */
  desk: EditorDeskRecord;
  /** Bản dài đang xem, null khi chưa có. */
  currentAssetId: number | null;
  /** Còn chỉnh sửa chưa nằm trong bản xuất. */
  hasExportChanges: boolean;
  /** Có lượt xuất đang chờ hoặc đang chạy. */
  activeJob: boolean;
}

/** Gộp bản ghi kho và tình trạng bản đang xem thành sự kiện cho quyết định; dùng chung cho trang và server action. */
export function editorPublishFactsOf({ desk, currentAssetId, hasExportChanges, activeJob }: FactsSource): EditorPublishFacts {
  const { status, uploadStatus, youtubeVideoId, error, legacyDraftOps, approvalPending, qcPassed, slimRewriting, elderHeld } = desk;

  return { status, uploadStatus, youtubeVideoId, error, legacyDraftOps, approvalPending, qcPassed, slimRewriting, elderHeld, currentAssetId, hasExportChanges, activeJob };
}

/** Tạo kết quả bị khoá. */
function blocked(block: EditorPublishBlock): EditorPublishDecision {
  return { kind: null, block };
}

/** Lý do chặn dùng chung cho cả duyệt và đăng, theo thứ tự ưu tiên; null khi không có chặn. */
function commonBlock(facts: EditorPublishFacts): EditorPublishBlock | null {
  const isPublished = Boolean(facts.youtubeVideoId) || facts.status === EDITOR_VIDEO_STATUS.published;
  const blocks: [boolean, EditorPublishBlock][] = [
    [isPublished, EditorPublishBlock.Published],
    [facts.uploadStatus === EDITOR_UPLOAD_STATUS.uploading, EditorPublishBlock.Uploading],
    [facts.uploadStatus === EDITOR_UPLOAD_STATUS.scheduled, EditorPublishBlock.Scheduled],
    [facts.currentAssetId === null, EditorPublishBlock.NoExport],
    [facts.activeJob, EditorPublishBlock.Exporting],
    [facts.hasExportChanges, EditorPublishBlock.Unexported],
    [facts.legacyDraftOps > 0, EditorPublishBlock.LegacyDraft],
  ];
  const hit = blocks.find(([blockedNow]) => blockedNow);

  return hit ? hit[1] : null;
}

/** Chặn riêng của đường đăng bản ready, cùng điều kiện với reserveVideoPublish. */
function publishBlock(facts: EditorPublishFacts): EditorPublishBlock | null {
  const blocks: [boolean, EditorPublishBlock][] = [
    [facts.approvalPending, EditorPublishBlock.ApprovalPending],
    [!facts.qcPassed, EditorPublishBlock.QcNotPassed],
    [facts.slimRewriting, EditorPublishBlock.SlimRewriting],
    [facts.elderHeld, EditorPublishBlock.ElderHold],
  ];
  const hit = blocks.find(([blockedNow]) => blockedNow);

  return hit ? hit[1] : null;
}

/** Bản ready tới nút đăng; bản đang chờ chủ kênh duyệt phải đi đường duyệt. */
function readyDecision(facts: EditorPublishFacts): EditorPublishDecision {
  const block = publishBlock(facts);
  if (block) return blocked(block);

  return { kind: EditorPublishKind.Publish, block: null };
}

/** Xưởng phim cho duyệt hoặc đăng đúng bản đang xem, không bao giờ tự đăng. */
export function editorPublishDecision(facts: EditorPublishFacts): EditorPublishDecision {
  const block = commonBlock(facts);
  if (block) return blocked(block);
  if (facts.status === EDITOR_VIDEO_STATUS.ready) return readyDecision(facts);
  if (canOwnerApprove(facts)) return { kind: EditorPublishKind.Approve, block: null };

  return blocked(EditorPublishBlock.NotReviewable);
}

/** Nháp màn cũ đọc từ kho, đã qua schema. */
interface LegacyDraftSnapshot {
  /** Bản xuất mà nháp được tạo trên đó. */
  sourceAssetId: number;
  /** Các thao tác chưa áp dụng. */
  ops: readonly unknown[];
}

/** Nháp cũ cần so với bản xuất hiện tại. */
interface LegacyDraftCheck {
  /** Nháp đọc từ kho, null khi chưa có. */
  draft: LegacyDraftSnapshot | null;
  /** Bản dài hiện tại của video. */
  assetId: number | null;
}

/** Số thao tác nháp cũ còn hiệu lực: chỉ nháp tạo trên đúng bản xuất hiện tại. */
export function pendingLegacyOps({ draft, assetId }: LegacyDraftCheck): number {
  if (!draft || assetId === null) return 0;

  const isCurrentDraft = draft.sourceAssetId === assetId;

  return isCurrentDraft ? draft.ops.length : 0;
}

/** Yêu cầu mở bản xuất cần so với bản đang phát. */
interface ExportRequest {
  /** Giá trị `?v=` hoặc `?asset=`, undefined khi không yêu cầu. */
  requested: string | undefined;
  /** Bản dài đang phát, null khi chưa có. */
  currentAssetId: number | null;
}

/** `?v=` hoặc `?asset=` yêu cầu một bản không còn là bản đang phát. */
export function requestedExportMismatch({ requested, currentAssetId }: ExportRequest): boolean {
  if (requested === undefined) return false;

  return requested !== String(currentAssetId);
}

/** Cảnh cần chọn sẵn từ `?shot=`. */
interface ShotSelection {
  /** Các đoạn của bản dựng kèm shot gốc trong EDL. */
  segments: readonly (Pick<RadioEditorSegment, "index"> & { originalShot?: { shotId: string } })[];
  /** Giá trị `?shot=`. */
  shot: string | undefined;
  /** Bản xuất đã được người dùng chỉ rõ và khớp bản hiện tại. */
  assetConfirmed: boolean;
}

/** Đoạn của `?shot=`: chỉ khi asset đã được xác nhận và shot có trong bản dựng. */
export function initialSegmentIndex({ segments, shot, assetConfirmed }: ShotSelection): number | undefined {
  if (!assetConfirmed || !shot) return undefined;

  return segments.find((segment) => segment.originalShot?.shotId === shot)?.index;
}
