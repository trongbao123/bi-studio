/** Trần cứng số lượt viết chương AI mỗi ngày (giờ VN) trên toàn hệ thống; app_settings `chapter_writes_per_day` ghi đè. */
export const MAX_CHAPTER_WRITES_PER_DAY = 2;

/** Múi giờ tính "ngày" của trần lượt viết chương. */
export const CHAPTER_WRITE_TIME_ZONE = "Asia/Ho_Chi_Minh";

/** Tiền tố khoá app_settings đếm lượt viết chương trong ngày: `chapter_writes:<YYYY-MM-DD giờ VN>`. */
export const CHAPTER_WRITE_COUNT_KEY_PREFIX = "chapter_writes:";

/** Khoá app_settings chứa trần ghi đè dạng `{ "limit": số nguyên >= 0 }`; 0 = dừng viết hẳn. */
export const CHAPTER_WRITE_LIMIT_KEY = "chapter_writes_per_day";

/** Chế độ `writeChapterStep` mở đầu một chương mới — chỉ lượt này ăn suất. */
export const CHAPTER_WRITE_START_MODE = "start" as const;
