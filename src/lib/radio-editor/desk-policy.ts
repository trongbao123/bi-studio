import type { Video } from "@/db/schema";
import { canOwnerApprove } from "@/lib/video-review";
import { EDITOR_DESK_MESSAGE } from "./constants/export.constant";
import { EditorPublishKind } from "./enums/EditorPublishKind.enum";
import { EditorUploadStatus } from "./enums/EditorUploadStatus.enum";
import { EditorVideoStatus } from "./enums/EditorVideoStatus.enum";
import type { RadioEditorSegment } from "./types";

export { EditorPublishKind };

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
}

/** Kết quả quyết định: việc làm được, hoặc lý do bị khoá. */
export interface EditorPublishDecision {
  /** Việc cho phép, null khi bị khoá. */
  kind: EditorPublishKind | null;
  /** Lý do bị khoá, null khi cho phép. */
  reason: string | null;
}

/** Tạo kết quả bị khoá. */
function blocked(reason: string): EditorPublishDecision {
  return { kind: null, reason };
}

/** Lý do chặn dùng chung cho cả duyệt và đăng, theo thứ tự ưu tiên; null khi không có chặn. */
function commonBlock(facts: EditorPublishFacts): string | null {
  const isPublished = Boolean(facts.youtubeVideoId) || facts.status === EditorVideoStatus.Published;
  const blocks: [boolean, string][] = [
    [isPublished, EDITOR_DESK_MESSAGE.published],
    [facts.uploadStatus === EditorUploadStatus.Uploading, EDITOR_DESK_MESSAGE.uploading],
    [facts.uploadStatus === EditorUploadStatus.Scheduled, EDITOR_DESK_MESSAGE.scheduled],
    [facts.currentAssetId === null, EDITOR_DESK_MESSAGE.noExport],
    [facts.activeJob, EDITOR_DESK_MESSAGE.exporting],
    [facts.hasExportChanges, EDITOR_DESK_MESSAGE.unexported],
    [facts.legacyDraftOps > 0, EDITOR_DESK_MESSAGE.legacyDraft],
  ];
  const hit = blocks.find(([blockedNow]) => blockedNow);

  return hit ? hit[1] : null;
}

/** Bản ready tới nút đăng; bản đang chờ chủ kênh duyệt phải đi đường duyệt. */
function readyDecision(facts: EditorPublishFacts): EditorPublishDecision {
  if (facts.approvalPending) return blocked(EDITOR_DESK_MESSAGE.approvalPending);

  return { kind: EditorPublishKind.Publish, reason: null };
}

/** Xưởng phim cho duyệt hoặc đăng đúng bản đang xem, không bao giờ tự đăng. */
export function editorPublishDecision(facts: EditorPublishFacts): EditorPublishDecision {
  const reason = commonBlock(facts);
  if (reason) return blocked(reason);
  if (facts.status === EditorVideoStatus.Ready) return readyDecision(facts);
  if (canOwnerApprove(facts)) return { kind: EditorPublishKind.Approve, reason: null };

  return blocked(EDITOR_DESK_MESSAGE.notReviewable);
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
  assetId: number | undefined;
}

/** Số thao tác nháp cũ còn hiệu lực: chỉ nháp tạo trên đúng bản xuất hiện tại. */
export function pendingLegacyOps({ draft, assetId }: LegacyDraftCheck): number {
  if (!draft || assetId === undefined) return 0;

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
