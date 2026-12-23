/** Số viết bằng chữ, chỉ số trong mảng là giá trị. */
export const NUMBER_WORDS: readonly string[] = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];
/** Từ đứng trước làm cặp số thành ngày, vòng, đội hình hoặc số ghép, không phải tỉ số. */
export const NOT_SCORE_BEFORE: readonly string[] = [
  "mười", "mươi", "trăm", "nghìn", "triệu", "thứ", "hạng", "vòng", "cả", "mỗi", "tháng", "ngày", "số", "lượt", "mùa", "phút", "sơ đồ", "đội hình", "U",
];
/** Đơn vị khiến một dải tăng dần chắc chắn là số đếm. */
export const HARD_UNITS: readonly string[] = ["tuổi", "triệu", "tỷ", "tỉ", "tân binh", "bản hợp đồng", "%"];
/** Đơn vị chỉ tính là số đếm khi câu không có đủ hai đội. */
export const SOFT_UNITS: readonly string[] = [
  "ngày", "tuần", "tháng", "năm", "giờ", "phút", "mùa", "lần", "trận", "người", "cầu thủ", "vị trí", "tiền đạo", "tiền vệ", "hậu vệ",
];
/** Từ đứng sau cho thấy cặp chữ là câu nói thường ("một không khí", "hai ba lần"). */
export const NOT_SCORE_AFTER_WORDS: readonly string[] = [
  "khí", "gian", "hề", "thể", "thành", "ai", "phải", "chỉ", "cần", "ngừng", ...HARD_UNITS, ...SOFT_UNITS,
];
/** Động từ hay cụm báo trước một tỉ số. */
export const SCORE_CONTEXT_WORDS: readonly string[] = [
  "thắng", "thua", "hòa", "hoà", "dẫn", "gỡ", "đánh bại", "hạ", "vượt qua", "đè bẹp", "tỷ số", "tỉ số", "chia điểm", "kết thúc", "cầm chân", "cầm hòa", "cầm hoà",
];
/** Động từ nói đội đứng trước nó là bên thắng. */
export const WIN_VERBS: readonly string[] = [
  "(?<!bàn )thắng", "đánh bại", "hạ gục", "hạ", "vượt qua", "đè bẹp", "vùi dập", "khuất phục", "quật ngã", "đánh gục", "giành (?:trọn )?(?:ba|3) điểm",
];
/** Động từ nói đội đứng trước nó là bên thua. */
export const LOSS_VERBS: readonly string[] = ["thua", "thất bại", "gục ngã", "phơi áo", "bại trận"];
/** Động từ nói trận hoà. */
export const DRAW_VERBS: readonly string[] = ["hòa", "hoà", "chia điểm", "cầm chân"];
