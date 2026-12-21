/**
 * Bộ thẻ thể loại của kênh chuyện đời do chủ kênh chọn theo điểm vidIQ, xếp theo thứ tự ưu tiên:
 * sáu thẻ đầu sinh hashtag, cả bộ vào mô tả và vào tags của mọi video.
 */
export const LIFE_GENRE_TAGS = [
  "truyện tuổi già",
  "kể chuyện đêm khuya",
  "chuyện gia đình",
  "tâm sự tuổi già",
  "tuổi xế chiều",
  "đọc truyện ngủ ngon",
  "truyện đêm khuya",
  "chuyện đời thường",
  "tuổi già",
  "tâm sự người già",
  "chuyện tuổi xế chiều",
] as const;

/** Số hashtag cuối cùng; đối thủ dùng 5–8 và YouTube bỏ qua toàn bộ khi quá 15. */
export const LIFE_HASHTAG_COUNT = 6;
/** Số từ tối thiểu của một cụm tìm kiếm riêng của truyện. */
export const LIFE_STORY_TAG_MIN_WORDS = 2;
/** Số từ tối đa của một cụm tìm kiếm riêng của truyện. */
export const LIFE_STORY_TAG_MAX_WORDS = 5;
/** Số từ ngoài vốn từ chủ đề mà một cụm còn được chứa; quá mức này cụm là chi tiết vật dụng hoặc địa điểm. */
export const LIFE_STORY_TAG_MAX_UNKNOWN_WORDS = 1;
/** Số từ thuộc vốn từ chủ đề tối thiểu để cụm là chủ đề thay vì chi tiết rời. */
export const LIFE_STORY_TAG_MIN_KNOWN_WORDS = 2;

/** Vốn từ quan hệ gia đình và tình huống mà người xem gõ khi tìm truyện; chuẩn hoá chữ thường có dấu. */
export const LIFE_THEME_WORDS: ReadonlySet<string> = new Set([
  "mẹ", "má", "cha", "bố", "ba", "con", "cháu", "ông", "bà", "cụ", "dâu", "rể", "chồng", "vợ", "anh", "chị", "em",
  "nàng", "nội", "ngoại", "gia", "đình", "nhà", "cũ", "già", "trẻ", "ruột", "nuôi", "kế", "ghẻ", "dì", "người", "trai", "gái",
  "bất", "hiếu", "thảo", "bội", "bạc", "phản", "tình", "ly", "hôn", "dị", "thừa", "di", "chúc", "tài", "sản",
  "đuổi", "bỏ", "rơi", "bị", "hối", "hận", "tha", "thứ", "dưỡng", "lão", "viện", "cô", "đơn", "đoàn", "tụ", "sum", "họp",
  "hy", "sinh", "báo", "ơn", "nghĩa", "nghèo", "giàu", "trắng", "tay", "trở", "về", "tuổi", "xế", "chiều", "không", "nhận",
  "khổ", "cực", "lòng", "đời", "thương", "giận", "khinh", "ép", "hắt", "hủi", "vô", "tham", "lam", "ích", "kỷ",
]);

/** Từ chỉ quan hệ và biến thể vùng miền của nó, quy về một dạng để so thẻ với nội dung truyện. */
export const LIFE_RELATION_WORDS: Readonly<Record<string, string>> = {
  "mẹ": "mẹ", "má": "mẹ", "cha": "cha", "bố": "cha", "ba": "cha", "tía": "cha", "con": "con", "cháu": "cháu", "ông": "ông", "bà": "bà",
  "dâu": "dâu", "rể": "rể", "chồng": "chồng", "vợ": "vợ", "anh": "anh", "chị": "chị", "em": "em", "dì": "dì", "nội": "nội", "ngoại": "ngoại",
};

/** "ba" đứng trước các từ này là số đếm ("ba năm", "ba đứa", "ba anh em"), dù từ trước là xưng hô ("với ba đứa con"); "ba anh" nghĩa cha của anh bị bỏ sót — chấp nhận. */
export const LIFE_COUNT_UNIT_WORDS: ReadonlySet<string> = new Set([
  "năm", "ngày", "tháng", "tuần", "đêm", "giờ", "phút", "giây", "tuổi", "lần", "đứa", "người", "cái", "con", "chiếc", "căn", "mảnh",
  "đồng", "lượng", "chỉ", "tờ", "cuốn", "cây", "mươi", "chục", "trăm", "nghìn", "ngàn", "vạn", "triệu", "tỷ", "tỉ", "hôm", "bữa", "buổi",
  "sào", "mẫu", "thước", "mét", "dặm", "xu", "câu", "điều", "miếng", "quả", "đôi", "chén", "bát", "thằng", "chuyến", "trận",
  "anh", "chị", "em", "bà", "ông", "cô", "chú", "cậu", "mợ", "dì", "bác", "thím", "cháu",
]);

/** "ba mẹ con", "ba má con": từ thứ hai sau "ba" là "con" thì là ba người (mẹ và hai con), không phải cha. */
export const LIFE_COUNT_GROUP_TAIL = "con";

/** Từ đứng ngay sau "ba" cho thấy đang gọi/xưng cha ("ba ơi", "ba mẹ", "ba tôi"). */
export const LIFE_FATHER_NEXT_WORDS: ReadonlySet<string> = new Set([
  "ơi", "mẹ", "má", "tôi", "nó", "mày", "tao", "của", "ruột", "dượng", "già",
]);

/** Từ đứng ngay trước "ba" cho thấy đang nói về cha ("của ba", "với ba", "gọi ba"). */
export const LIFE_FATHER_PREVIOUS_WORDS: ReadonlySet<string> = new Set([
  "của", "với", "gọi", "nhớ", "thương", "giỗ", "mộ", "bàn", "thờ",
]);

/**
 * Từ vừa là cha (miền Nam) vừa là số đếm/thành ngữ ("ba năm", "ba chân bốn cẳng", "ba lô").
 * Trong truyện chỉ quy về cha khi đứng cạnh từ xưng hô; thà bỏ sót thẻ "cha" còn hơn gắn thẻ cha cho truyện không có cha.
 */
export const LIFE_FATHER_OR_COUNT_WORD = "ba";
/** Từ "nàng" đứng trước "dâu" là cách gọi khác của con dâu. */
export const LIFE_DAUGHTER_IN_LAW_PREFIX = "nàng";
/** Từ "dâu" theo sau "nàng" trong "nàng dâu". */
export const LIFE_DAUGHTER_IN_LAW_WORD = "dâu";
/** Dạng chuẩn thay "nàng" trong "nàng dâu", để thành "con dâu". */
export const LIFE_CHILD_WORD = "con";

/** Cặp quan hệ ghép phải đứng liền nhau trong truyện, vì "mẹ" và "chồng" rời nhau chưa đủ chứng minh có mẹ chồng. */
export const LIFE_RELATION_COMPOUNDS: readonly string[] = [
  "mẹ chồng", "cha chồng", "mẹ vợ", "cha vợ", "con dâu", "con rể", "mẹ kế", "cha dượng", "dì ghẻ", "mẹ ghẻ", "nhà chồng",
];

/** Câu mở đầu đoạn giới thiệu kênh, đứng trước tên kênh. */
export const LIFE_INTRO_LEAD = "Kênh";
/** Phần nối giữa tên kênh và danh sách cụm thể loại. */
export const LIFE_INTRO_BRIDGE = "mang đến";
/** Câu khép đoạn giới thiệu kênh. */
export const LIFE_INTRO_CLOSING = "Mỗi đêm một câu chuyện đời lắng đọng, để cô bác nghe cho lòng nhẹ lại và dễ ngủ.";

/** Nhãn mốc thời gian chỉ là số thứ tự, không nói gì về cảnh. */
export const LIFE_NEUTRAL_CHAPTER_LABEL = /^Phần\s+\d+$/u;
/** YouTube chỉ nhận mục lục khi có ít nhất ba mốc. */
export const LIFE_MIN_CHAPTERS = 3;
/** Byte dự phòng cho ghi công nhạc và ảnh nối vào mô tả sau khi ghép. */
export const LIFE_DESCRIPTION_CREDIT_RESERVE_BYTES = 700;
