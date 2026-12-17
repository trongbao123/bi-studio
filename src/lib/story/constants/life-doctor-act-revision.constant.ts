/** Số hồi/phần tối đa Doctor sửa trong một vòng (ưu tiên phần có lỗi nặng nhất). */
export const LIFE_DOCTOR_MAX_ACT_REVISIONS_PER_ROUND = 3;

/** Trần số từ của một phần gửi sửa — giữ đầu ra mỗi lượt ≲ 6k từ. */
export const LIFE_DOCTOR_SEGMENT_MAX_WORDS = 6000;

/** Trần token đầu ra của một lượt sửa một phần. */
export const LIFE_DOCTOR_SEGMENT_MAX_OUTPUT_TOKENS = 12000;

/** Số từ đầu và cuối của mỗi hồi khác đưa vào phần tóm tắt giữ mạch. */
export const LIFE_DOCTOR_SUMMARY_EDGE_WORDS = 25;

/** Nhiệt độ sinh của lượt sửa một phần. */
export const LIFE_DOCTOR_SEGMENT_TEMPERATURE = 0.5;
