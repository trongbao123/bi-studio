import { HOURS_PER_DAY, MS_PER_DAY, MS_PER_HOUR } from "@/lib/video-highlights";
import { StoryStage } from "@/lib/story-flow/enums/StoryStage.enum";
import { FlowStepKey } from "../enums/FlowStepKey.enum";
import { KpiKey } from "../enums/KpiKey.enum";
import { TaskTab } from "../enums/TaskTab.enum";

/** Dùng lại hằng thời gian của lib/video-highlights. */
export { HOURS_PER_DAY, MS_PER_DAY, MS_PER_HOUR };

/** Số mili giây một phút. */
export const MS_PER_MINUTE = 60_000;

/** Độ lệch múi giờ Việt Nam so với UTC, tính bằng giờ. */
export const VN_OFFSET_HOURS = 7;

/** CTR từ mức này trở lên tô xanh (%). */
export const CTR_GOOD_AT = 4;

/** CTR dưới mức này tô vàng (%). */
export const CTR_LOW_BELOW = 3;

/** Giữ chân phút 2 từ mức này trở lên tô xanh (%). */
export const RETENTION_GOOD_AT = 45;

/** Giữ chân phút 2 dưới mức này tô vàng (%). */
export const RETENTION_LOW_BELOW = 35;

/** Điểm QC đạt từ mức này trở lên. */
export const QC_PASS_AT = 80;

/** Điểm QC từ mức này tới dưới mức đạt là cần xem. */
export const QC_REVIEW_AT = 70;

/** Khoá kênh Chuyện Đời Lắng Đọng (Doctor chấm ba mức). */
export const LIFE_CHANNEL_KEY = "chuyen-doi";

/** Số dòng việc tối đa hiện trong khối việc. */
export const MAX_VISIBLE_TASKS = 5;

/** Số dòng việc tối đa gửi xuống trình duyệt. */
export const MAX_CLIENT_TASKS = 50;

/** Việc cập nhật dưới ngưỡng này (giờ) là mới. */
export const FRESH_TASK_HOURS = 24;

/** Việc không gấp cập nhật từ ngưỡng này (ngày) là cũ. */
export const OLD_TASK_DAYS = 4;

/** Số phút trong một giờ, để đổi chữ tuổi việc. */
export const MINUTES_PER_HOUR = 60;

/** Chữ tuổi việc khi vừa cập nhật dưới một phút. */
export const JUST_NOW_TEXT = "Vừa xong";

/** Đường dẫn viết truyện mới. */
export const NEW_STORY_HREF = "/series/new";

/** Nhãn nút chính khi hết việc. */
export const NEW_STORY_LABEL = "Viết truyện mới";

/** Số mục tối đa của hàng cảnh báo. */
export const MAX_ALERTS = 5;

/** Snapshot số liệu YouTube cũ hơn mức này (giờ) là chưa cập nhật. */
export const STALE_SNAPSHOT_HOURS = 26;

/** Trang chi phí AI, nơi xem lượt vẽ ảnh. */
export const USAGE_HREF = "/usage";

/** Trang AI theo việc. */
export const AI_ROUTING_HREF = "/studio/ai";

/** Trang theo dõi hệ thống. */
export const MONITOR_HREF = "/studio/monitor";

/** Trang Kênh, nơi cấp lại quyền từng kênh. */
export const ANALYTICS_HREF = "/studio/analytics";

/** Số khung giờ tối thiểu để kết luận giờ đẹp. */
export const MIN_HOUR_SLOTS = 2;

/** Số video tối thiểu mỗi khung giờ. */
export const MIN_VIDEOS_PER_SLOT = 2;

/** Tuần xem lùi tối đa. */
export const WEEK_OFFSET_MIN = -8;

/** Tuần xem tiến tối đa. */
export const WEEK_OFFSET_MAX = 4;

/** Số ngày của tuần lịch. */
export const DAYS_PER_WEEK = 7;

/** Nhãn thứ theo `getUTCDay` (0 là Chủ Nhật). */
export const WEEKDAY_LABELS: readonly string[] = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

/** Chỉ số thứ Hai trong `getUTCDay`. */
export const MONDAY_INDEX = 1;

/** Độ dài chuỗi ngày dạng yyyy-mm-dd. */
export const ISO_DAY_LENGTH = 10;

/** Số chữ số khi in ngày, tháng. */
export const DATE_PART_WIDTH = 2;

/** Chữ hiện khi thiếu số liệu. */
export const MISSING_TEXT = "—";

/** Số bước nhỏ nhất của badge trước khi hiện "99+". */
export const BADGE_MAX = 99;

/** Chữ badge khi vượt mức tối đa. */
export const BADGE_OVERFLOW_TEXT = "99+";

/** Mốc giờ bắt đầu buổi sáng theo giờ Việt Nam. */
export const MORNING_FROM_HOUR = 5;

/** Mốc giờ bắt đầu buổi trưa. */
export const NOON_FROM_HOUR = 11;

/** Mốc giờ bắt đầu buổi chiều. */
export const AFTERNOON_FROM_HOUR = 14;

/** Mốc giờ bắt đầu buổi tối. */
export const EVENING_FROM_HOUR = 18;

/** Lời chào buổi sáng. */
export const GREETING_MORNING = "Chào buổi sáng";

/** Lời chào buổi trưa. */
export const GREETING_NOON = "Chào buổi trưa";

/** Lời chào buổi chiều. */
export const GREETING_AFTERNOON = "Chào buổi chiều";

/** Lời chào buổi tối. */
export const GREETING_EVENING = "Chào buổi tối";

/** Số chữ số thập phân khi làm tròn chênh điểm. */
export const POINT_DECIMALS = 1;

/** Hệ số làm tròn chênh điểm. */
export const POINT_SCALE = 10;

/** Mũi tên tăng. */
export const ARROW_UP = "▲";

/** Mũi tên giảm. */
export const ARROW_DOWN = "▼";

/** Nhãn từng tab việc. */
export const TASK_TAB_LABELS: Record<TaskTab, string> = {
  [TaskTab.Fix]: "Gỡ kẹt",
  [TaskTab.ReviewStory]: "Duyệt truyện",
  [TaskTab.ReviewVideo]: "Duyệt video",
  [TaskTab.Machine]: "Máy đang làm",
};

/** Gợi ý trách nhiệm dưới mỗi tab việc. */
export const TASK_TAB_HINTS: Record<TaskTab, string> = {
  [TaskTab.Fix]: "Video bị giữ hoặc máy đang chờ bạn mở khoá",
  [TaskTab.ReviewStory]: "Đọc dàn ý và truyện AI viết xong",
  [TaskTab.ReviewVideo]: "Xem video đã dựng trước khi đăng",
  [TaskTab.Machine]: "Chỉ theo dõi, không cần bạn bấm",
};

/** Thứ tự bốn tab. */
export const TASK_TAB_ORDER: readonly TaskTab[] = [TaskTab.Fix, TaskTab.ReviewStory, TaskTab.ReviewVideo, TaskTab.Machine];

/** Tab theo bước của chương khi việc đang cần chủ kênh. */
export const OWNER_TAB_BY_STAGE: Record<StoryStage, TaskTab> = {
  [StoryStage.Outline]: TaskTab.ReviewStory,
  [StoryStage.Write]: TaskTab.Fix,
  [StoryStage.ReviewStory]: TaskTab.ReviewStory,
  [StoryStage.Render]: TaskTab.Fix,
  [StoryStage.ReviewVideo]: TaskTab.ReviewVideo,
  [StoryStage.Publish]: TaskTab.Fix,
};

/** Tám bước của dải quy trình chương, theo thứ tự. */
export const FLOW_STEP_ORDER: readonly FlowStepKey[] = [
  FlowStepKey.Outline, FlowStepKey.Write, FlowStepKey.Doctor, FlowStepKey.Review, FlowStepKey.Voice, FlowStepKey.Art, FlowStepKey.Render, FlowStepKey.Publish,
];

/** Nhãn từng bước của dải quy trình. */
export const FLOW_STEP_LABELS: Record<FlowStepKey, string> = {
  [FlowStepKey.Outline]: "Dàn ý",
  [FlowStepKey.Write]: "Viết",
  [FlowStepKey.Doctor]: "Doctor",
  [FlowStepKey.Review]: "Duyệt",
  [FlowStepKey.Voice]: "Giọng",
  [FlowStepKey.Art]: "Ảnh",
  [FlowStepKey.Render]: "Dựng",
  [FlowStepKey.Publish]: "Đăng",
};

/** Bước đang đứng của chương theo bước vòng đời. */
export const CURRENT_STEP_BY_STAGE: Record<StoryStage, FlowStepKey> = {
  [StoryStage.Outline]: FlowStepKey.Outline,
  [StoryStage.Write]: FlowStepKey.Write,
  [StoryStage.ReviewStory]: FlowStepKey.Review,
  [StoryStage.Render]: FlowStepKey.Render,
  [StoryStage.ReviewVideo]: FlowStepKey.Review,
  [StoryStage.Publish]: FlowStepKey.Publish,
};

/** Đường dẫn trang theo dõi hàng dựng. */
export const RENDER_QUEUE_HREF = "/studio/monitor";

/** Số từ tối đa của ô chữ thumbnail. */
export const THUMB_WORDS = 3;

/** Số ký tự tối đa của ô chữ thumbnail. */
export const THUMB_MAX_CHARS = 18;

/** Địa chỉ gốc ảnh thumbnail YouTube. */
export const YOUTUBE_THUMB_BASE = "https://i.ytimg.com/vi";

/** Cỡ ảnh thumbnail YouTube dùng cho ô nhỏ. */
export const YOUTUBE_THUMB_FILE = "mqdefault.jpg";

/** Số màu nền ô chữ thumbnail luân phiên. */
export const THUMB_TILE_COUNT = 4;

/** Số truyện đang viết tối đa hiện ở thẻ. */
export const MAX_WRITING_STORIES = 3;

/** Số khung ngang của sparkline. */
export const SPARK_WIDTH = 280;

/** Số khung dọc của sparkline. */
export const SPARK_HEIGHT = 48;

/** Số điểm tối thiểu để vẽ sparkline. */
export const SPARK_MIN_POINTS = 3;

/** Số ngày cuối của sparkline vẽ nét đứt vì YouTube chưa đủ số. */
export const SPARK_PARTIAL_DAYS = 2;

/** Khoảng đệm dọc của sparkline. */
export const SPARK_PADDING = 4;

/** Phần dọc dành cho biên của sparkline (đệm trên + đệm dưới + dư). */
export const SPARK_MARGIN = 10;

/** Thang phần trăm. */
export const PERCENT_FULL = 100;

/** Chữ đơn vị của thẻ số video. */
export const VIDEO_UNIT_TEXT = "video";

/** Chữ so sánh 7 ngày. */
export const COMPARE_WEEK_TEXT = "so với 7 ngày trước";

/** Chữ so sánh 28 ngày. */
export const COMPARE_MONTH_TEXT = "so với 28 ngày trước";

/** Nhãn bốn thẻ KPI. */
export const KPI_LABELS: Record<KpiKey, string> = {
  [KpiKey.Views]: "Lượt xem 28 ngày",
  [KpiKey.Ctr]: "CTR",
  [KpiKey.Retention]: "Giữ chân phút 2",
  [KpiKey.Published]: "Video đã đăng",
};

/** Chữ trạng thái video đã đăng. */
export const VIDEO_STATUS_PUBLISHED = "Đã đăng";

/** Chữ trạng thái video hẹn giờ. */
export const VIDEO_STATUS_SCHEDULED = "Hẹn giờ";

/** Trạng thái đăng khi video đã lên lịch trên YouTube. */
export const SCHEDULED_UPLOAD = "scheduled" as const;

/** Vai của lượt chấm kịch bản. */
export const CRITIC_ROLE = "critic" as const;

/** Vai của lượt chấm dàn ý. */
export const OUTLINE_DOCTOR_ROLE = "outline-doctor" as const;

/** Số video gần đây hiện trong bảng. */
export const RECENT_VIDEO_LIMIT = 6;
