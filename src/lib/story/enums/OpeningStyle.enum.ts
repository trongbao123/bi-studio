/** Kiểu mở mà Writer đã chọn cho bản truyện được lưu. */
export enum OpeningStyle {
  /** Người dẫn hé biến cố rồi chào kênh. */
  TRAILER = "TRAILER",
  /** Bắt đầu ngay tại cuộc đối đầu của tiêu đề. */
  MID_SCENE = "MID_SCENE",
  /** Theo chân nhân vật đang chạy đua với hạn chót. */
  CLOCK = "CLOCK",
  /** Mở bằng câu thoại gắt của kẻ gây chuyện rồi lùi về nguyên nhân (kiểu 1 của đối thủ). */
  RIVAL_QUOTE = "RIVAL_QUOTE",
  /** Chào kênh, câu gắt, rồi hỏi khán giả nên nhịn hay dạy lại (kiểu 2 của đối thủ). */
  RIVAL_CHANNEL_QUESTION = "RIVAL_CHANNEL_QUESTION",
  /** Người dẫn tóm việc sốc rồi "mọi chuyện bắt đầu từ ngày…" (kiểu 3 của đối thủ). */
  RIVAL_SHOCK_SUMMARY = "RIVAL_SHOCK_SUMMARY",
  /** Câu suy ngẫm về tuổi già rồi mời nghe câu chuyện (kiểu 4 của đối thủ). */
  RIVAL_REFLECTION = "RIVAL_REFLECTION",
}
