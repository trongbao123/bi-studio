/** Ký tự mở đầu khiến chuỗi dán được hiểu là JSON. */
export const PASTED_JSON_OPEN = "{";

/** Khối code markdown bọc JSON mà web AI hay trả về. */
export const PASTED_JSON_FENCE = /```(?:json)?\s*([\s\S]*?)```/i;

/** Xuống dòng kiểu Windows/Mac cũ, đổi về `\n`. */
export const PASTED_LINE_BREAK = /\r\n?/g;

/** Báo lỗi khi ô dán trống. */
export const PASTED_EMPTY_ERROR = "Ô dán đang trống.";

/** Báo lỗi khi JSON không đọc được. */
export const PASTED_JSON_ERROR = "JSON hỏng — kiểm lại dấu ngoặc/dấu phẩy rồi dán lại.";

/** Báo lỗi khi JSON thiếu nội dung truyện. */
export const PASTED_CONTENT_ERROR = "JSON thiếu trường \"content\" (hoặc \"story\") chứa nội dung truyện.";
