import type { Video } from "@/db/schema";
import type { QcCriterion } from "@/lib/crew/qc-types";
import type { VideoToolId } from "@/lib/flow/video-tools";

/** Tên từng tiêu chí QC bằng lời thường. */
export const QC_CRITERION_LABELS: Record<QcCriterion, string> = {
  visualMatch: "Ảnh khớp với lời kể",
  pacing: "Nhịp kể và độ dài",
  characterConsistency: "Nhân vật giữ nhất quán",
  voice: "Giọng đọc rõ, không vấp",
  musicSfx: "Nhạc nền không át giọng",
  retentionRisk: "Giữ chân người xem",
  subtitles: "Phụ đề đúng và dễ đọc",
  technical: "Hình và tiếng không lỗi kỹ thuật",
};

/** Múi giờ chủ kênh nhìn giờ hẹn đăng. */
export const VIEW_TIME_ZONE = "Asia/Ho_Chi_Minh";

/** Số cảnh tối đa kể tên trong lời giải thích một tiêu chí. */
export const MAX_NAMED_MOMENTS = 4;

/** Dấu thập phân tiếng Việt. */
export const DECIMAL_COMMA = ",";

/** Trạng thái video cho phép đăng lại YouTube khi lần đăng trước lỗi. */
export const REPUBLISH_VIDEO_STATUS: Video["status"] = "ready";

/** Trạng thái đăng YouTube bị lỗi. */
export const FAILED_UPLOAD_STATUS: Video["uploadStatus"] = "failed";

/** Công cụ dựng lại video. */
export const RERENDER_TOOL = "rerender" satisfies VideoToolId; // clean-scan-allow: hằng có tên cho id công cụ do video-tools.ts khai báo

/** Ngôn ngữ định dạng giờ ngày (chỉ để lấy dạng 24 giờ, ngày/tháng). */
export const VIEW_LOCALE = "en-GB";

/** Hiện số hai chữ số (09, 19). */
export const TWO_DIGITS = "2-digit";

/** Mốc vạch đỏ tối đa trên thanh phát. */
export const MAX_QC_MARKERS = 12;

/** Neo tới ô sửa chương bị giữ trên trang chương. */
export const EDIT_HELD_ANCHOR = "#edit-held";
