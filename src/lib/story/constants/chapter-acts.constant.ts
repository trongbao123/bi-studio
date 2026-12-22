/** Nhãn dòng "Lời hứa" luôn đứng đầu danh sách facts của dàn ý. */
export const OUTLINE_PROMISE_LABEL = "lời hứa";

/** Số ký tự tối đa của nhãn một dòng "Nhãn: giá trị" trong dàn ý. */
export const OUTLINE_LABEL_MAX_CHARS = 40;

/** Dấu đầu dòng của một nhịp trong dàn ý. */
export const OUTLINE_BEAT_PREFIX = /^-\s+/u;

/** Dòng tiêu đề hồi trong dàn ý: "Hồi 2", "## HỒI 2 — …", "- Hồi 2: …". */
export const OUTLINE_ACT_HEADING = /^[#*\s-]*hồi\s*(\d+)(?!\d)/iu;

/** Dòng "Nhãn: giá trị" của dàn ý, nhãn không mở đầu bằng gạch đầu dòng. */
export const OUTLINE_FACT_LINE = /^([^:\n-][^:\n]*):\s*(.*)$/u;
