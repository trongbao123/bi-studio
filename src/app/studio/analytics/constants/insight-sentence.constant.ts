/** Số ký tự tối đa của câu nhận định trên một dòng video. */
export const INSIGHT_MAX_LENGTH = 140;

/** Dấu cắt gắn cuối câu nhận định bị rút gọn. */
export const INSIGHT_ELLIPSIS = "…";

/** Tiền tố "Video #id (kênh …)" mà báo cáo AI mở đầu, kèm dấu nối theo sau. */
export const INSIGHT_PREFIX_PATTERN = /^\s*Video\s*#\d+\s*\([^)]*\)\s*[:,.\-–—]?\s*/i;

/** Ký hiệu đầu dòng của markdown cần bỏ trước khi lấy câu. */
export const INSIGHT_MARKDOWN_LEAD_PATTERN = /^[\s#*>\-]+/;

/** Câu kết thúc ở dấu chấm, hỏi hoặc than theo sau là khoảng trắng hoặc hết chuỗi. */
export const INSIGHT_SENTENCE_PATTERN = /^(.+?[.!?])(?:\s|$)/;

/** Thuật ngữ kỹ thuật và chữ thay thế bằng lời thường. */
export const INSIGHT_WORD_REPLACEMENTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bCTR\b/gi, "tỉ lệ bấm xem"],
];

/** Dấu câu và khoảng trắng thừa ở cuối đoạn bị cắt. */
export const INSIGHT_TRAILING_PUNCTUATION_PATTERN = /[\s,;:\-–—]+$/;
