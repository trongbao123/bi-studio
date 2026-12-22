import { Urgency } from "@/lib/story-flow/enums/Urgency.enum";
import { ProgressBucket } from "../enums/ProgressBucket.enum";
import { StoryTab } from "../enums/StoryTab.enum";

/** Giá trị cờ bật trên địa chỉ. */
export const FLAG_ON = "1";

/** Các nhóm cần chủ kênh ra tay. */
export const MINE_URGENCIES: readonly Urgency[] = [Urgency.Urgent, Urgency.Yours];

/** Dấu kết hợp Unicode, bỏ đi khi so tên. */
export const COMBINING_MARKS = /\p{M}/gu;

/** Chữ đ thường, đổi thành d khi so tên. */
export const D_STROKE = /đ/g;

/** Địa chỉ trang Truyện. */
export const STORIES_PATH = "/stories";

/** Ngôn ngữ hiển thị số. */
export const DISPLAY_LOCALE = "vi-VN";

/** Định dạng số nguyên kiểu Việt. */
export const WORD_COUNT_FORMAT = new Intl.NumberFormat(DISPLAY_LOCALE);

/** Cỡ dấu tích trong ô bước đã xong. */
export const CHECK_ICON_SIZE = 14;

/** Độ đậm nét dấu tích. */
export const CHECK_STROKE_WIDTH = 3;

/** Cỡ biểu tượng ô tìm. */
export const SEARCH_ICON_SIZE = 16;

/** Số ký tự tối đa ô tìm. */
export const MAX_SEARCH_LENGTH = 80;

/** Chữ nút khi máy đang làm. */
export const MACHINE_WORKING_LABEL = "Máy đang làm";


/** Số ngày của kỳ so sánh KPI. */
export const DAYS_IN_KPI_WINDOW = 7;

/** Số mili giây một ngày. */
export const MS_PER_DAY = 86_400_000;

/** Địa chỉ tạo truyện mới. */
export const NEW_SERIES_HREF = "/series/new";

/** Tên hiển thị của tab. */
export const TAB_LABELS: Record<StoryTab, string> = {
  [StoryTab.Mine]: "Cần bạn làm",
  [StoryTab.Machine]: "Máy đang làm",
  [StoryTab.Done]: "Đã đăng",
  [StoryTab.All]: "Tất cả",
};

/** Thứ tự tab. */
export const TAB_ORDER: readonly StoryTab[] = [StoryTab.Mine, StoryTab.Machine, StoryTab.Done, StoryTab.All];

/** Tên và màu năm ô tiến độ, theo thứ tự thanh. */
export const BUCKET_STYLE: readonly { bucket: ProgressBucket; label: string; color: string }[] = [
  { bucket: ProgressBucket.Published, label: "Đã đăng", color: "var(--st-published, var(--ok, #34d399))" },
  { bucket: ProgressBucket.Rendering, label: "Đang dựng", color: "var(--st-running, var(--run, #22d3ee))" },
  { bucket: ProgressBucket.Review, label: "Chờ duyệt", color: "var(--st-review, var(--warn, #fbbf24))" },
  { bucket: ProgressBucket.Writing, label: "Đang viết", color: "var(--st-writing, var(--accent))" },
  { bucket: ProgressBucket.Outline, label: "Dàn ý", color: "var(--st-outline, var(--dim, #8e93a6))" },
];
