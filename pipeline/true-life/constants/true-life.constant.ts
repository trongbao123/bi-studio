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
