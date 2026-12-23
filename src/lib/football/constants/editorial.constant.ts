/** Thẻ mở khối dữ liệu báo trong prompt. */
export const DATA_OPEN = "<du-lieu-bao>";
/** Thẻ đóng khối dữ liệu báo. */
export const DATA_CLOSE = "</du-lieu-bao>";
/** Số tin tối đa sau biên tập. */
export const MAX_PICKS = 12;
/** Số tin mong muốn tối thiểu; ít hơn mà có quyết định bị loại thì biên tập lại. */
export const TARGET_MIN_PICKS = 8;
/** Câu trích ngắn hơn ngần này từ không tính là dẫn chứng. */
export const MIN_QUOTE_WORDS = 5;
/** Trần lượt AI biên tập mỗi bản. */
export const EDITORIAL_MAX_CALLS = 2;
/** Chỗ cho câu trả lời biên tập, gồm phần suy nghĩ của model. */
export const EDITORIAL_MAX_OUTPUT_TOKENS = 32_000;
