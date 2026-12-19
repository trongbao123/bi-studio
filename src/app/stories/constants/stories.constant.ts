import { Urgency } from "@/lib/story-flow/enums/Urgency.enum";
import { RowGroup } from "../enums/RowGroup.enum";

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

/** Địa chỉ chọn bộ truyện để lên dàn ý chương mới (nơi có hành động lên dàn ý). */
export const PLAN_OUTLINE_HREF = "/series";

/** Ngôn ngữ hiển thị số và giờ. */
export const DISPLAY_LOCALE = "vi-VN";

/** Múi giờ hiển thị giờ hẹn đăng. */
export const DISPLAY_TIME_ZONE = "Asia/Ho_Chi_Minh";

/** Chữ số hai chữ số của giờ và phút. */
export const TWO_DIGIT = "2-digit";

/** Định dạng giờ:phút theo giờ Việt Nam. */
export const HOUR_MINUTE_FORMAT = new Intl.DateTimeFormat(DISPLAY_LOCALE, { hour: TWO_DIGIT, minute: TWO_DIGIT, hour12: false, timeZone: DISPLAY_TIME_ZONE });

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

/** Tên nhóm hàng. */
export const GROUP_TITLES: Record<RowGroup, string> = {
  [RowGroup.Mine]: "Cần bạn làm",
  [RowGroup.Machine]: "Máy đang làm",
  [RowGroup.Done]: "Đã đăng",
};

/** Thứ tự nhóm trên bảng. */
export const GROUP_ORDER: readonly RowGroup[] = [RowGroup.Mine, RowGroup.Machine, RowGroup.Done];
