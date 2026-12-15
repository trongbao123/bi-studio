/** Một câu nói còn đủ chỗ cho chữ lớn ở tối đa ba dòng. */
export const LIFE_CAPTION_LIMITS = { minWords: 3, maxWordsPerLine: 7, maxCharsPerLine: 24, minRows: 2, maxRows: 3 } as const;

/** Chữ phủ không dùng ký hiệu chia mảnh hay lược bỏ câu. */
export const LIFE_CAPTION_FRAGMENT = /[\/\n\r…]|\.{3}/u;
