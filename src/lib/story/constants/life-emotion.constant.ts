/** Từ gọi tên cảm xúc và phẩm chất kẻ gây chuyện mà người dẫn đối thủ view cao dùng dày (trung vị ~4/1000 từ). */
export const LIFE_EMOTION_TERMS: readonly string[] = [
  "đau", "đau đớn", "đau lòng", "xót", "xót xa", "uất", "uất ức", "nghẹn", "nghẹn ngào", "tức giận", "tức nghẹn", "phẫn nộ",
  "nhục", "nhục nhã", "tủi", "tủi nhục", "khóc", "nước mắt", "run rẩy", "chết lặng", "sững sờ", "bàng hoàng", "tái mặt",
  "cay đắng", "đắng cay", "bất hiếu", "vô ơn", "trơ trẽn", "độc ác", "tàn nhẫn", "bạc tình", "bạc bẽo", "quả báo", "phũ phàng",
  "căm phẫn", "oan ức", "hận", "nhẫn tâm", "vô lương tâm", "ê chề", "nức nở", "rơi lệ", "lặng người", "thương tâm",
];

/** Cụm móc câu người dẫn dùng để kéo người nghe sang hồi sau. */
export const LIFE_HOOK_TERMS: readonly string[] = ["nào ngờ", "ai ngờ", "không ngờ", "ngờ đâu", "đâu ngờ", "nào hay", "ai hay", "sự thật là", "hóa ra"];

/** Cách người dẫn gọi khán giả để hỏi và bình luận trực tiếp. */
export const LIFE_ADDRESS_TERMS: readonly string[] = ["quý cô bác", "quý vị", "quý thính giả", "các bác", "cô bác"];

/** Số từ làm đơn vị mật độ. */
export const LIFE_EMOTION_WORDS_PER_UNIT = 1000;

/** Ngưỡng tối thiểu từ cảm xúc trên 1000 từ: đối thủ đo được 1,5–8,0, trung vị 3,95; lấy dưới trung vị. */
export const LIFE_EMOTION_MIN_EMOTION_DENSITY = 3.5;

/** Ngưỡng tối thiểu câu hỏi trên 1000 từ: đối thủ đo được 1,6–8,9, trung vị 4,4; lấy dưới trung vị. */
export const LIFE_EMOTION_MIN_QUESTION_DENSITY = 4;

/** Ngưỡng tối thiểu móc câu trên 1000 từ: đối thủ đo được 0,13–0,49, trung vị 0,24; lấy dưới trung vị. */
export const LIFE_EMOTION_MIN_HOOK_DENSITY = 0.2;

/** Ngưỡng tối thiểu lời gọi khán giả trên 1000 từ: đối thủ đo được 0–1,2, trung vị 0,24; lấy dưới trung vị. */
export const LIFE_EMOTION_MIN_ADDRESS_DENSITY = 0.2;

/** Số chữ số thập phân khi nêu mật độ trong lỗi. */
export const LIFE_EMOTION_DECIMALS = 1;

/** Dấu hỏi kết câu hỏi. */
export const LIFE_EMOTION_QUESTION_MARK = /\?/gu;

/** Ký tự chữ hoặc số: ranh giới từ tiếng Việt (không dùng \b vì \b không coi chữ có dấu là chữ). */
export const LIFE_EMOTION_WORD_CHAR = "[\\p{L}\\p{N}]";
