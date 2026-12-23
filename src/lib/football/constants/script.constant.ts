/** Cách đọc giờ bóng lăn trong prompt. */
export const VN_KICKOFF_FORMAT: Intl.DateTimeFormatOptions = {
  timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "numeric", day: "numeric", month: "numeric", hour12: false,
};
/** Trần lượt AI viết mỗi bản. */
export const WRITER_MAX_CALLS = 2;
/** Chỗ cho kịch bản và phần suy nghĩ của model. */
export const WRITER_MAX_OUTPUT_TOKENS = 32_000;
/** Độ dài bản tin đầy đủ (từ). */
export const SCRIPT_MIN_WORDS = 1300;
/** Trần độ dài bản tin (từ). */
export const SCRIPT_MAX_WORDS = 1700;
/** Ít tin thì sàn co còn ngần này từ mỗi tin. */
export const MIN_WORDS_PER_STORY = 200;
/** Ít tin thì trần co còn ngần này từ mỗi tin. */
export const MAX_WORDS_PER_STORY = 300;
/** Trùng liền ngần này từ với bài báo là chép câu. */
export const COPIED_RUN_WORDS = 12;
/** Tin đồn phải có một trong các cách nói dè dặt này, cạnh tên báo. */
export const HEDGE_WORDS: readonly string[] = [
  "theo", "tin đồn", "đồn", "chưa chính thức", "chưa được xác nhận", "chưa xác nhận", "được cho là", "đưa tin",
];
