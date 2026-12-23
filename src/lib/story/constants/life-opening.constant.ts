/** Số từ đầu truyện bị soát quay ngược thời gian: 5 phút ở ~3,07 từ/giây (đo từ ba video thật, 23/12/2026). */
export const LIFE_TIME_JUMP_SCAN_WORDS = 920;

/** Tốc độ đọc đo từ ba video thật (23/12/2026). */
export const LIFE_SPOKEN_WORDS_PER_SECOND = 3.07;

/** Số lần tối đa yêu cầu web viết lại hồi đầu; hết lượt thì vẫn nhận truyện kèm cảnh báo. */
export const LIFE_OPENING_MAX_REWRITES = 2;

/** Số ký tự của câu vi phạm trích vào cảnh báo cho chủ kênh. */
export const LIFE_TIME_JUMP_QUOTE_CHARS = 200;

/** Luật mở đầu của chủ kênh (23/12/2026) đưa cho người viết, ưu tiên hơn mọi lời dặn mở đầu khác. */
export const LIFE_SCENE_OPENING_RULE = [
  "LUẬT MỞ ĐẦU CỦA CHỦ KÊNH (thay mọi lời dặn hoặc đoạn mẫu nào nói khác về cách mở truyện):",
  "- Mở bằng một cảnh xung đột đang diễn ra và đi tiếp đúng cảnh đó, theo thứ tự thời gian, ít nhất 5 phút lời đọc (khoảng 920 từ đầu truyện): đối đáp, hành động, phản ứng của người chung quanh.",
  "- Trong đoạn đó KHÔNG quay ngược thời gian: không viết “Mọi chuyện bắt đầu từ…”, không mở câu bằng “Ba tuần trước”, “Bốn ngày trước” hay mốc tương tự. Chuyện quá khứ chỉ xen 1–2 câu ngay trong cảnh rồi quay về việc đang xảy ra.",
  "- Trong 3 phút lời đọc đầu (khoảng 550 từ) không có đoạn tả cảnh hay tả đồ vật dài: mỗi chi tiết gói trong một câu, đi cùng việc đang xảy ra (thay cho lời dặn tả giác quan dày ở đoạn này).",
].join("\n");

/** Luật mở đầu đưa cho người chấm (biên tập viên, Critic, Script Doctor). */
export const LIFE_SCENE_CRITIC_RULE =
  "Phần mở là một cảnh xung đột đang diễn ra và đi tiếp đúng cảnh đó ít nhất 5 phút lời đọc, không quay ngược thời gian; quá khứ chỉ xen 1–2 câu; 3 phút đầu không tả cảnh hay đồ vật dài. Luật này thay mọi mô tả kiểu mở nào nói khác.";

/** Luật hồi 1 đưa cho bước lên dàn ý. */
export const LIFE_SCENE_OUTLINE_RULE = [
  "HỒI 1 CỦA DÀN Ý (thay mọi yêu cầu nào nói khác):",
  "- Ý đầu tiên là một cảnh xung đột đang diễn ra; các ý còn lại của hồi 1 tiếp diễn chính cảnh mở đầu đó theo thứ tự thời gian.",
  "- Chuyện quá khứ đặt sau hồi 1, trong hồi 1 chỉ nhắc 1–2 câu; không lên ý quay ngược thời gian.",
].join("\n");

/** Câu chung đầu mỗi kiểu mở: ba câu đầu nói thẳng sự việc. */
export const LIFE_SCENE_HOOK_RULE =
  "Ba câu đầu nói bằng lời thường ai đang làm gì với ai và người bị hại sắp mất gì; không châm ngôn, ẩn dụ hay so sánh trừu tượng.";

/** Cách mở riêng của kiểu thoại gắt. */
export const LIFE_SCENE_QUOTE_OPENING =
  "Truyện bắt đầu bằng trọn một lời thoại gay gắt, đặt trong ngoặc kép, mà người gây sự nói thẳng với nhân vật chính; câu kế nói rõ ai vừa làm gì. Không chào kênh.";

/** Cách mở riêng của kiểu chào kênh. */
export const LIFE_SCENE_GREETING_OPENING = [
  "Đoạn 1 là câu thoại gắt (trong ngoặc kép) của người gây sự và việc đang xảy ra, gọn trong 2–3 câu.",
  "Đoạn 2 là lời chào ngắn, mở bằng “Mến chào quý cô bác” và có nêu tên kênh.",
  "Đoạn 3 là một câu hỏi quý cô bác chọn giữa hai cách xử sự cụ thể (trong 45 giây đầu), rồi đi tiếp đúng cảnh đang dở.",
].join(" ");

/** Cách mở riêng của kiểu tóm việc sốc. */
export const LIFE_SCENE_SHOCK_OPENING =
  "Mở bằng 3–5 câu người dẫn nêu việc sốc đang xảy ra ngay lúc này, có tên và tuổi nhân vật chính, rồi đi tiếp chính cảnh ấy. Không hỏi điều gì đã dẫn tới việc đó.";

/** Cách mở riêng của kiểu suy ngẫm, đứng trước câu mời nghe mang tên truyện. */
export const LIFE_SCENE_REFLECTION_OPENING =
  "Đoạn 1 là cảnh xung đột trong 2–3 câu. Đoạn 2 là một câu nêu nỗi sợ cụ thể của người già mà cảnh đó chạm tới, rồi một câu mở bằng “Mời quý vị cùng nghe” và đọc đúng TÊN TRUYỆN. Sau đó đi tiếp đúng cảnh đang dở.";
