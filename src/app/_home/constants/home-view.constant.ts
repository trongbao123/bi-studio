import { ClipboardCheck, Film, PenLine, Upload, type LucideIcon } from "lucide-react";
import { EventStatus } from "@/lib/home/enums/EventStatus.enum";
import { StateTone } from "@/lib/home/enums/StateTone.enum";
import { StoryStage } from "@/lib/story-flow/enums/StoryStage.enum";

/** Biểu tượng nhỏ ở góc ô thumbnail theo bước của chương. */
export const STAGE_ICONS: Record<StoryStage, LucideIcon> = {
  [StoryStage.Outline]: PenLine,
  [StoryStage.Write]: PenLine,
  [StoryStage.ReviewStory]: ClipboardCheck,
  [StoryStage.Render]: Film,
  [StoryStage.ReviewVideo]: ClipboardCheck,
  [StoryStage.Publish]: Upload,
};

/** Cỡ biểu tượng trong nút và chip. */
export const ICON_SIZE = 16;

/** Cỡ biểu tượng nhỏ ở góc ô thumbnail. */
export const BADGE_ICON_SIZE = 11;

/** Trang tiến độ từng chương. */
export const STORIES_HREF = "/stories";

/** Trang viết truyện mới. */
export const NEW_STORY_PATH = "/series/new";

/** Trang tiến độ khi hết việc. */
export const PROGRESS_LABEL = "Xem tiến độ";

/** Nhãn của thẻ việc. */
export const TASKS_ARIA_LABEL = "Việc cần bạn";

/** Số khung xương của khối việc khi đang tải. */
export const TASK_SKELETON_ROWS = 4;

/** Số ô màu nền thumbnail luân phiên. */
export const TILE_KEYS: readonly string[] = ["a", "b", "c", "d"];

/** Chữ nút chung của thẻ lỗi. */
export const RELOAD_LABEL = "Tải lại";

/** Đường dẫn tải lại trang. */
export const HOME_HREF = "/";

/** Cỡ dấu × của chip lọc kênh. */
export const FILTER_ICON_SIZE = 14;

/** Cỡ biểu tượng trong tiêu đề thẻ. */
export const HEAD_ICON_SIZE = 18;

/** Nhãn thẻ đang dựng. */
export const RENDER_ARIA_LABEL = "Đang dựng";

/** Chữ khi máy rảnh. */
export const MACHINE_IDLE_TITLE = "Máy rảnh";

/** Trang theo dõi hàng dựng. */
export const MONITOR_PATH = "/studio/monitor";

/** Trang Kênh. */
export const ANALYTICS_PATH = "/studio/analytics";

/** Trang danh sách video. */
export const VIDEOS_PATH = "/videos";

/** Trang lịch trong bảng Truyện. */
export const SCHEDULE_PATH = "/stories";

/** Số khung xương của bảng video. */
export const VIDEO_SKELETON_ROWS = 4;

/** Số khung xương của danh sách truyện. */
export const STORY_SKELETON_ROWS = 3;

/** Số khung xương của danh sách cảnh báo. */
export const ALERT_SKELETON_ROWS = 3;

/** Nhãn thẻ lịch đăng. */
export const SCHEDULE_ARIA_LABEL = "Lịch đăng";

/** Nhãn thẻ cảnh báo. */
export const ALERTS_ARIA_LABEL = "Cảnh báo hệ thống";

/** Chữ chip trạng thái giờ đăng. */
export const EVENT_STATUS_TEXT: Record<EventStatus, string> = {
  [EventStatus.Scheduled]: "Hẹn giờ",
  [EventStatus.Published]: "Đã đăng",
  [EventStatus.Pending]: "Chưa lên YouTube",
};

/** Màu chip trạng thái giờ đăng. */
export const EVENT_STATUS_TONE: Record<EventStatus, StateTone> = {
  [EventStatus.Scheduled]: StateTone.Run,
  [EventStatus.Published]: StateTone.Ok,
  [EventStatus.Pending]: StateTone.Warn,
};

/** Ghi chú khi đang đọc hạn mức chậm. */
export const CHECKING_LIMITS_TEXT = "Đang kiểm tra hạn mức Kaggle và vidIQ…";

/** Chữ khi mọi thứ ổn. */
export const ALL_OK_TEXT = "Mọi thứ ổn";

/** Mô tả khi mọi thứ ổn. */
export const ALL_OK_HINT = "Việc hằng ngày chạy đủ, AI còn lượt, GPU còn giờ.";

/** Chữ nút gập/mở tên tám bước của thẻ việc. */
export const STEPS_TOGGLE_LABEL = "Xem 8 bước";

/** Cỡ biểu tượng nhỏ trong thẻ việc (dấu tích, đồng hồ, mũi tên gập). */
export const CARD_ICON_SIZE = 14;

/** Nhãn cột điểm khi chưa chấm. */
export const SCORE_COLUMN_LABEL = "Điểm";

/** Nhãn cột thời hạn đăng. */
export const DEADLINE_COLUMN_LABEL = "Thời hạn";

/** Nhãn cột thời gian việc đã chờ. */
export const WAITED_COLUMN_LABEL = "Đã chờ";

/** Chữ trạng thái bước đã xong trong danh sách tám bước. */
export const STEP_DONE_TEXT = "Xong";

/** Chữ trạng thái bước hiện tại trong danh sách tám bước. */
export const STEP_CURRENT_TEXT = "Đang ở đây";

/** Chữ trạng thái bước hiện tại bị dừng trong danh sách tám bước. */
export const STEP_FAILED_TEXT = "Đang bị dừng";

/** Chữ trạng thái bước chưa tới trong danh sách tám bước. */
export const STEP_TODO_TEXT = "Chưa tới";
