import type { Video } from "@/db/schema";
import { EditorPublishBlock } from "../enums/EditorPublishBlock.enum";

/** Khoá vai trong sổ crew_jobs và cổng QC yêu cầu duyệt tay. */
export const RADIO_EXPORT_CONTRACT = {
  /** Các lượt dựng tay xuất hiện dưới vai Film Editor trong Studio. */
  role: "film-editor",
  /** QC máy hoặc biên tập đang giữ bản nguồn. */
  held: "held",
  /** Đánh dấu QC duyệt qua ngưỡng tự đăng. */
  publish: "publish",
  /** Bản xuất của editor luôn chuyển đến chủ kênh trước khi đăng. */
  approval: "approval",
  /** Bản editor xuất luôn chờ chủ kênh duyệt. */
  ownerPolicy: "approve",
} as const;

/** Thông báo của trang và action duyệt/đăng của Xưởng phim. */
export const EDITOR_DESK_MESSAGE = {
  /** Không tìm thấy video hoặc không phải Chuyện đời. */
  videoNotFound: "Không tìm thấy video.",
  /** Chưa đăng nhập Studio. */
  unauthorized: "Cần đăng nhập Studio.",
  /** Tiêu đề khi ?v=/?asset= không phải bản hiện tại. */
  staleExportTitle: "Bản xuất được chọn không còn là bản hiện tại",
  /** Mô tả khi ?v=/?asset= không phải bản hiện tại. */
  staleExportHint: "Mở lại bản xuất hiện tại trước khi chỉnh timeline.",
  /** Bìa đã đổi sau lúc chủ kênh xem. */
  staleCover: "Bìa vừa đổi, tải lại trang rồi duyệt",
  /** Tiêu đề khi chưa có đoạn nào để chỉnh. */
  noSourceTitle: "Chưa có nguồn dựng",
  /** Giải thích khi chưa có đoạn nào để chỉnh. */
  noSourceHint: "Video chưa có timeline khớp bản xuất nên chưa chỉnh theo cảnh được.",
} as const;

/** Câu hiển thị cho từng lý do khoá nút duyệt/đăng. */
export const EDITOR_BLOCK_MESSAGE: Record<EditorPublishBlock, string> = {
  [EditorPublishBlock.Published]: "Video đã đăng lên YouTube.",
  [EditorPublishBlock.Uploading]: "Video đang tải lên YouTube.",
  [EditorPublishBlock.Scheduled]: "Video đang chờ đăng lên YouTube.",
  [EditorPublishBlock.NoExport]: "Chưa có bản xuất để duyệt.",
  [EditorPublishBlock.Exporting]: "Đang xuất video, chờ xuất xong rồi duyệt.",
  [EditorPublishBlock.Unexported]: "Xuất video để áp dụng chỉnh sửa trước khi duyệt.",
  [EditorPublishBlock.LegacyDraft]: "Còn nháp ở màn cũ chưa áp dụng: mở màn cũ để dựng lại hoặc hoàn tác trước khi duyệt.",
  [EditorPublishBlock.ApprovalPending]: "Bản xuất còn cờ chờ duyệt của Xưởng phim nhưng video không nằm trong hàng chờ duyệt, nên chưa đăng được. Chỉnh sửa rồi xuất lại video để đưa về hàng chờ duyệt.",
  [EditorPublishBlock.NotReviewable]: "Video chưa ở bước duyệt hoặc đăng.",
  [EditorPublishBlock.QcNotPassed]: "QC chưa đạt hoặc chưa chấm đúng bản đang xem, chưa đăng được.",
  [EditorPublishBlock.SlimRewriting]: "Video đang giữ để viết lại, chưa đăng được.",
  [EditorPublishBlock.ElderHold]: "Chương hoặc bản gộp đang bị giữ ở luồng viết lại cho người lớn tuổi, chưa đăng được.",
};

/** Trạng thái video mà quyết định duyệt/đăng phân biệt; giá trị phải còn trong schema DB. */
export const EDITOR_VIDEO_STATUS = {
  /** Đã dựng xong, chờ lệnh đăng. */
  ready: "ready",
  /** Đã lên YouTube. */
  published: "published",
} as const satisfies Record<string, Video["status"]>;

/** Trạng thái tải lên mà quyết định duyệt/đăng phân biệt; giá trị phải còn trong schema DB. */
export const EDITOR_UPLOAD_STATUS = {
  /** Đang tải lên YouTube. */
  uploading: "uploading",
  /** Đã hẹn giờ đăng. */
  scheduled: "scheduled",
} as const satisfies Record<string, Video["uploadStatus"]>;
