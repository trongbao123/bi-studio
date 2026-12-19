import { ChannelCardStatus } from "../enums/ChannelCardStatus.enum";
import { VideoHighlight } from "../enums/VideoHighlight.enum";

/** Số điểm lệch giữ chân phút 2 từ đó mới nói cao hơn/thấp hơn mức chung của kênh. */
export const MIN2_GAP_POINTS = 5;

/** Số ngày của một tuần khi so xu hướng lượt xem. */
export const WEEK_DAYS = 7;

/** Độ dài chuỗi ngày dạng YYYY-MM-DD. */
export const ISO_DAY_LENGTH = 10;

/** Số ngày tối thiểu để so tuần này với tuần trước. */
export const MIN_DAYS_FOR_TREND = 14;

/** Bước làm tròn lên của đỉnh trục dọc. */
export const AXIS_ROUND_STEP = 10;

/** Số nhãn ngày tối đa trên trục ngang. */
export const AXIS_LABEL_COUNT = 5;

/** Cạnh của khung vẽ biểu đồ (viewBox 0 0 100 100); cũng là thang phần trăm. */
export const CHART_SIZE = 100;

/** Ngôn ngữ định dạng ngày đăng. */
export const DATE_LOCALE = "vi-VN";

/** Múi giờ hiện ngày đăng. */
export const VN_TIME_ZONE = "Asia/Ho_Chi_Minh";

/** Thang phần trăm của số so sánh xu hướng. */
export const PERCENT_SCALE = 100;

/** Đường dẫn bắt đầu cấp lại quyền YouTube cho một kênh. */
export const YOUTUBE_CONNECT_PATH = "/api/youtube/connect";

/** Chữ hiện thay cho ngày đăng khi chưa biết. */
export const NO_PUBLISH_DATE_LABEL = "—";

/** Câu của thẻ kênh khi mất kết nối. */
export const OFFLINE_SENTENCE = "Cần cấp lại quyền xem số liệu YouTube.";

/** Câu của thẻ kênh khi chưa đăng video nào. */
export const NO_VIDEO_SENTENCE = "Chưa có video nào được đăng. Duyệt các video đang chờ để kênh bắt đầu có người xem.";

/** Chữ khi giữ chân của video chênh dưới ngưỡng so với mức chung. */
export const MIN2_SAME_TEXT = "ngang mức chung";

/** Chữ trạng thái hiện cạnh tên kênh. */
export const CHANNEL_CARD_STATUS_LABELS: Record<ChannelCardStatus, string> = {
  [ChannelCardStatus.Offline]: "Mất kết nối",
  [ChannelCardStatus.NoVideo]: "Chưa có video",
  [ChannelCardStatus.Watching]: "Đang theo dõi",
  [ChannelCardStatus.Rising]: "Đang lên",
  [ChannelCardStatus.Slowing]: "Đang chậm lại",
};

/** Nhãn chữ của video kéo kênh lên/lùi. */
export const VIDEO_HIGHLIGHT_LABELS: Record<VideoHighlight, string> = {
  [VideoHighlight.Best]: "Kéo kênh lên",
  [VideoHighlight.Worst]: "Kéo kênh lùi",
};

/** Nhãn định dạng của video dài trong danh sách bản đăng. */
export const LONG_FORMAT_LABEL = "Video dài";

/** Tiền tố nhãn của Short; ghép với số thứ tự từ 1. */
export const SHORT_FORMAT_PREFIX = "Short";

/** Kênh có Facebook Reels đi kèm. */
export const REEL_CHANNEL = "lich-su";
