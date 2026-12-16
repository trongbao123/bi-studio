/** Tên gọi thay thế (tên riêng một từ) dùng khi tên nhân vật trùng truyện gần đây; thứ tự cố định để kết quả tất định. */
export const LIFE_REPLACEMENT_GIVEN_NAMES: readonly string[] = [
  "Lan", "Mai", "Cúc", "Sen", "Thảo", "Nhàn", "Hồng", "Liên", "Đào", "Quế", "Tâm", "Thu", "Huệ", "Ngọc", "Phượng",
  "Hiền", "Duyên", "Xuân", "Loan", "Vân", "Bình", "Tùng", "Khoa", "Hải", "Dũng", "Thắng", "Quang", "Phúc", "Lộc", "Tuấn",
];

/** Danh xưng đứng trước tên riêng trong tiêu đề / tên nhân vật; không phải tên. */
export const LIFE_NAME_HONORIFICS: readonly string[] = [
  "bà", "ông", "cô", "chú", "bác", "dì", "cụ", "anh", "chị", "thím", "mợ", "bố", "mẹ", "ba", "má", "cậu", "mệ", "o", "dượng",
];

/** Số truyện gần nhất mà tên nhân vật không được trùng. */
export const LIFE_NAME_WINDOW_STORIES = 10;
