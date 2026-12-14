/** Độ dài cửa sổ (ký tự) của đoạn prompt bị coi là rò. */
export const PROMPT_WINDOW_CHARS = 40;

/** Bước trượt cửa sổ: nhỏ hơn cửa sổ để bắt mọi đoạn ≥ cửa sổ + bước. */
export const PROMPT_WINDOW_STEP_CHARS = 10;

/** Phần tử list ngắn hơn cửa sổ vẫn được soi nguyên nếu đủ dài từ này. */
export const PROMPT_WINDOW_MIN_ITEM_CHARS = 12;

/** Bộ đệm tối đa cho đầu ra `git grep` (byte). */
export const GIT_GREP_MAX_BUFFER_BYTES = 64 * 1024 * 1024;
