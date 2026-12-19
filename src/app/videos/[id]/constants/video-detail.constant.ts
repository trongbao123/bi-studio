import type { QcCriterion } from "@/lib/crew/qc-types";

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

/** Điểm tối đa của thang QC. */
export const QC_SCORE_MAX = 100;

/** Dấu thập phân tiếng Việt. */
export const DECIMAL_COMMA = ",";

/** Mốc vạch đỏ tối đa trên thanh phát. */
export const MAX_QC_MARKERS = 12;
