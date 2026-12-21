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

/** Từ ngay sau "ba" chỉ có thể là xưng hô cha ("ba ơi", "ba tôi", "ba ruột"). */
export const LIFE_FATHER_NEXT_WORDS: ReadonlySet<string> = new Set(["ơi", "tôi", "nó", "mày", "tao", "ruột", "dượng"]);

/** "ba mẹ"/"ba má" chỉ là cha mẹ khi theo sau là người sở hữu ("ba mẹ tôi"); "ba mẹ con" là ba người. */
export const LIFE_FATHER_PARENT_PAIR_WORDS: ReadonlySet<string> = new Set(["mẹ", "má"]);

/** Người sở hữu đứng sau "ba mẹ"/"ba má" ("ba mẹ tôi", "ba má nó"). */
export const LIFE_FATHER_PARENT_PAIR_OWNERS: ReadonlySet<string> = new Set(["tôi", "nó", "mày", "tao", "em", "anh", "chị", "mình", "ơi"]);

/** Từ trước "ba" có thể nhận cha làm tân ngữ ("của ba", "nhớ ba", "giỗ ba") — chỉ tính khi sau "ba" là hết mệnh đề hoặc hư từ. */
export const LIFE_FATHER_OBJECT_VERBS: ReadonlySet<string> = new Set(["của", "với", "thương", "nhớ", "gọi", "thờ", "giỗ", "mộ"]);

/** Hư từ theo sau "ba" khi "ba" là tân ngữ chỉ người ("nhớ ba lắm", "của ba bị bán"); danh từ theo sau thì "ba" là số đếm. */
export const LIFE_FATHER_OBJECT_FOLLOWERS: ReadonlySet<string> = new Set([
  "bị", "được", "đã", "vẫn", "cũng", "sẽ", "đang", "rồi", "nữa", "lắm", "quá", "mà", "thì", "không", "chứ", "à", "ạ", "nhé", "đi",
]);

/** Từ trước "ba" biến nó thành số thứ tự/ngày tháng/phân số ("thứ ba", "tháng ba", "chia làm ba", "hai ba"). */
export const LIFE_ORDINAL_PREVIOUS_WORDS: ReadonlySet<string> = new Set([
  "thứ", "tháng", "mùng", "mồng", "lớp", "hạng", "làm", "phần", "một", "hai", "bốn", "năm", "sáu", "bảy", "tám", "chín", "mười",
]);

/** Ranh giới mệnh đề: dấu câu và xuống dòng; quy tắc từ trước/từ sau không được vượt qua ("Thứ ba, mẹ" không thành "ba mẹ"). */
export const LIFE_CLAUSE_BREAK = /[^\p{L}\p{M}\p{N}\s]+|\n+/u;

/** Dấu ngăn giữa các mệnh đề khi ghép lại để so cụm ghép ("nhà, chồng" không thành "nhà chồng"). */
export const LIFE_CLAUSE_JOINER = " | ";

/**
 * Từ vừa là cha (miền Nam) vừa là số đếm/thành ngữ ("ba năm", "ba chân bốn cẳng", "ba lô").
 * Trong truyện chỉ quy về cha ở vài mẫu xưng hô rõ ràng (xem các tập LIFE_FATHER_*); thà bỏ sót thẻ "cha" còn hơn gắn thẻ cha cho truyện không có cha.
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
