/** Số bài đọc được tối thiểu trước khi viết. */
export const MIN_ARTICLES = 3;

/** Số trang khác nhau tối thiểu trước khi viết. */
export const MIN_SITES = 2;

/** Số lần hỏng nội dung thì bỏ qua chuyện. */
export const MAX_FAILURES = 3;

/** Số lượt liền không tiến được vì hạ tầng thì bỏ qua chuyện. */
export const MAX_STALLS = 8;

/** Số chữ ít nhất của một bài mới tính là đọc được. */
export const MIN_ARTICLE_CHARS = 1_000;

/** Số byte lớn nhất của một trang bài báo. */
export const MAX_ARTICLE_BYTES = 5_000_000;

/** Thời gian chờ mỗi lượt tải bài. */
export const ARTICLE_TIMEOUT_MS = 20_000;

/** Số lần chuyển hướng được đi theo. */
export const MAX_ARTICLE_REDIRECTS = 5;

/** Số phần của một tập đọc khoảng một tiếng. */
export const SECTION_COUNT = { min: 34, max: 40 } as const;

/** Số ký tự của cả kịch bản; giọng máy của kênh đọc khoảng 13,7 ký tự mỗi giây nên mức dưới vừa đủ một tiếng. */
export const SCRIPT_CHARS = { min: 49_500, max: 66_000 } as const;

/** Số ký tự của một phần. */
export const SECTION_CHARS = { min: 850, max: 1_900 } as const;

/** Số ký tự tối đa của một câu để giọng đọc không hụt hơi. */
export const MAX_SENTENCE_CHARS = 220;

/** Câu ngắn hơn ngưỡng này được phép lặp. */
export const MIN_REPEAT_CHARS = 40;

/** Số lần tối đa một câu dài được lặp trong cả tập. */
export const MAX_REPEATS = 3;

/** Lời mời phải có ở phần cuối. */
export const INVITATIONS = ["bình luận", "đăng ký"] as const;

/** Lời kịch bản tự nhận chuyện thật ngay trong lời đọc. */
export const TRUTH_CLAIM = /(đây là|dựa trên)[^.!?]{0,30}có thật|chuyện có thật/i;

/** Dòng tiêu đề hoặc chỉ dẫn giọng không được có trong lời đọc. */
export const MARKUP = /^\s*#|\[[^\]]*\]/m;

/** Lời chào không được mở đầu tập. */
export const GREETING = /xin chào|kính chào|chào quý vị/i;

/** Chỗ ngắt giữa hai câu. */
export const SENTENCE_END = /(?<=[.!?…])\s+/;

/** Loại việc lập dàn ý. */
export const PLAN_JOB = "story-architect";

/** Loại việc viết lời đọc. */
export const WRITE_JOB = "script-doctor";

/** Loại việc soát. */
export const REVIEW_JOB = "fact-check";

/** Trần token của dàn ý. */
export const PLAN_TOKENS = 24_000;

/** Trần token của một lô viết. */
export const WRITE_TOKENS = 16_000;

/** Trần token của một lượt soát. */
export const REVIEW_TOKENS = 8_000;

/** Số phần viết trong một lượt. */
export const BATCH_SIZE = 5;

/** Số ký tự chừa cho chỗ nối giữa hai phần. */
export const JOIN_ALLOWANCE = 3;

/** Số phần trước đó đưa vào làm ngữ cảnh. */
export const RECENT_SECTIONS = 2;

/** Số ký tự tối đa của tiêu đề. */
export const MAX_TITLE_CHARS = 100;

/** Kênh nhận chuyện có thật. */
export const LIFE_CHANNEL_KEY = "chuyen-doi";

/** Số tập chưa đăng tối đa; đủ thì máy nghỉ viết chờ chủ kênh. */
export const MAX_WAITING_EPISODES = 2;

/** Tiền tố khoá sổ nháp trong app_settings. */
export const DRAFT_KEY_PREFIX = "trueLifeDraft:";

/** Video xếp hàng quá ngần này phút coi là chưa được gọi dựng. */
export const STRANDED_MINUTES = 30;

/** Khoá giao dịch của việc thêm tập chuyện có thật. */
export const STORE_LOCK = 1_000_720;

/** Luồng dựng video radio. */
export const BUILD_WORKFLOW = "render.yml";

/** Nhánh dùng khi chạy ngoài GitHub Actions. */
export const DEFAULT_BRANCH = "main";

/** Khoá lưu danh sách tập kẹt đã báo cho chủ kênh. */
export const BLOCK_NOTICE_KEY = "trueLifeBlockNotice";

/** Khoá lưu tình trạng kệ chuyện đã báo cho chủ kênh. */
export const SHELF_NOTICE_KEY = "trueLifeShelfNotice";
