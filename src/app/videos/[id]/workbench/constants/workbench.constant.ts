import { EditorPublishKind } from "@/lib/radio-editor/desk-policy";
import { VideoPhase } from "@/lib/story-flow/enums/VideoPhase.enum";
import { WorkbenchTone } from "../enums/WorkbenchTone.enum";
import type { WorkbenchChip } from "../primary-action";

/** Các mức thu phóng của timeline, pixel mỗi giây. */
export const ZOOM_LEVELS: readonly number[] = [3, 6, 12, 24];

/** Bề rộng tối thiểu của một khối trên làn, pixel, để khối ngắn vẫn bấm được. */
export const MIN_BLOCK_WIDTH_PX = 24;

/** Khoảng cách mục tiêu giữa hai mốc trên thước, pixel. */
export const RULER_SPACING_PX = 100;

/** Bội số của giây mà mốc thước làm tròn tới. */
export const RULER_STEP_SECONDS = 5;

/** Tỉ lệ bề rộng cửa sổ mà kim đứng cách mép trái khi phải kéo kim vào cửa sổ. */
export const NEEDLE_LEAD_RATIO = 0.25;

/** Hệ số làm tròn một chữ số thập phân. */
export const TENTH_SCALE = 10;

/** Chữ nút xuất video. */
export const EXPORT_LABEL = "Xuất video";

/** Chữ nút chính theo việc duyệt hoặc đăng được phép. */
export const REVIEW_LABEL: Record<EditorPublishKind, string> = {
  [EditorPublishKind.Approve]: "Duyệt và đăng",
  [EditorPublishKind.Publish]: "Đăng bản đã dựng",
};

/** Lý do nút khoá khi một thao tác khác đang chạy. */
export const BUSY_REASON = "Đang thực hiện thao tác, chờ một chút.";

/** Chip khi lượt xuất đang chờ runner nhận. */
export const CHIP_EXPORT_QUEUED: WorkbenchChip = { tone: WorkbenchTone.Run, text: "Đang chờ runner" };

/** Chip khi runner đang xuất video. */
export const CHIP_EXPORT_RUNNING: WorkbenchChip = { tone: WorkbenchTone.Run, text: "Đang xuất video" };

/** Chip khi lượt xuất gần nhất lỗi mà chỉnh sửa vẫn chưa nằm trong bản xuất. */
export const CHIP_EXPORT_FAILED: WorkbenchChip = { tone: WorkbenchTone.Bad, text: "Xuất video lỗi" };

/** Chip khi còn chỉnh sửa chưa nằm trong bản xuất. */
export const CHIP_UNEXPORTED: WorkbenchChip = { tone: WorkbenchTone.Warn, text: "Có thay đổi chưa xuất" };

/** Chip theo giai đoạn của video khi không có lượt xuất hay thay đổi nào đáng nói. */
export const CHIP_BY_PHASE: Record<VideoPhase, WorkbenchChip> = {
  [VideoPhase.Rendering]: { tone: WorkbenchTone.Run, text: "Đang dựng" },
  [VideoPhase.Failed]: { tone: WorkbenchTone.Bad, text: "Lỗi dựng" },
  [VideoPhase.Review]: { tone: WorkbenchTone.Warn, text: "Chờ duyệt" },
  [VideoPhase.Scheduled]: { tone: WorkbenchTone.Done, text: "Đã duyệt, chờ đăng" },
  [VideoPhase.Published]: { tone: WorkbenchTone.Done, text: "Đã đăng" },
};
