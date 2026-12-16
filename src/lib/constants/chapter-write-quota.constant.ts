/** Trần cứng số chương AI được viết mỗi ngày (giờ VN) trên toàn hệ thống; app_settings `chapter_writes_per_day` ghi đè. */
export const MAX_CHAPTER_WRITES_PER_DAY = 2;

/** Múi giờ tính "ngày" của trần chương viết. */
export const CHAPTER_WRITE_TIME_ZONE = "Asia/Ho_Chi_Minh";

/** Tiền tố khoá app_settings đếm chương viết trong ngày: `chapter_writes:<YYYY-MM-DD giờ VN>`, giá trị `{count, chapters:[id]}`. */
export const CHAPTER_WRITE_COUNT_KEY_PREFIX = "chapter_writes:";

/** Khoá app_settings chứa trần ghi đè dạng `{ "limit": số nguyên }`; số âm hoặc 0 = dừng viết hẳn, giá trị khác kiểu = dùng mặc định. */
export const CHAPTER_WRITE_LIMIT_KEY = "chapter_writes_per_day";
