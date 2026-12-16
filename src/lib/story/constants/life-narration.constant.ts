/** Tỉ lệ đoạn thoại tối đa của một truyện: đối thủ view cao đo được 6–24% câu thoại (trung vị ~15%), lấy trần 25%. */
export const LIFE_NARRATION_MAX_DIALOGUE_RATIO = 0.25;

/** Số đoạn thoại liền nhau tối đa: quá mức này nghe như kịch bản phim, không biết ai đang nói. */
export const LIFE_NARRATION_MAX_DIALOGUE_RUN = 3;

/** Số từ tối thiểu của đoạn chiêm nghiệm cuối (luật viết yêu cầu 150–300 từ, trừ hao cho cách đếm). */
export const LIFE_NARRATION_MIN_REFLECTION_WORDS = 120;

/** Truyện ngắn hơn mức này (số từ) chưa đủ để chấm giọng kể. */
export const LIFE_NARRATION_MIN_STORY_WORDS = 1500;

/** Số chuỗi thoại liền dài nhất được nêu thành góp ý theo đoạn. */
export const LIFE_NARRATION_MAX_RUN_ISSUES = 20;

/** Đoạn mở bằng gạch đầu dòng hoặc dấu ngoặc kép là đoạn thoại. */
export const LIFE_NARRATION_DIALOGUE_OPENER = /^\s*[—–-]\s|^\s*[“"«]/u;

/** Số phần trăm trong thông báo lỗi. */
export const LIFE_NARRATION_PERCENT = 100;

/** Vị trí báo lỗi chung cho nhận xét giọng kể. */
export const LIFE_NARRATION_LOCATION = "Giọng kể/toàn truyện";

/** Hướng xử lý ghi chung; cách sửa cụ thể nằm trong từng vấn đề. */
export const LIFE_NARRATION_FIX = "Sửa theo đúng hướng nêu ở vấn đề; giữ cốt truyện, tên và độ dài tương đương.";
