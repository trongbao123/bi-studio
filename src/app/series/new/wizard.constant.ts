/** Số dòng ô ý tưởng. */
export const IDEA_ROWS = 7;

/** Ý tưởng ngắn hơn mức này không đủ để AI dựng khung. */
export const MIN_IDEA_LENGTH = 10;

/** Số từ tối thiểu mỗi chương. */
export const MIN_TARGET_WORDS = 1000;

/** Số từ tối đa mỗi chương. */
export const MAX_TARGET_WORDS = 30000;

/** Bước nhảy của ô số từ. */
export const TARGET_WORDS_STEP = 500;

/** Thể loại mặc định của kênh chuyện đời. */
export const DEFAULT_GENRE = "chuyện đời";

/** Ba bước của form. */
export const STEPS: readonly { title: string; hint: string }[] = [
  { title: "Ý tưởng", hint: "Vài câu là đủ" },
  { title: "Kênh và thể loại", hint: "Nơi bộ truyện lên sóng" },
  { title: "Độ dài", hint: "Số từ mỗi chương" },
];

/** Ý mẫu để bấm điền nhanh. */
export const SAMPLE_IDEAS: readonly string[] = [
  "Người mẹ bán rau nuôi ba con ăn học, về già bị các con đùn đẩy nhau chăm",
  "Ông giáo về hưu bán nhà trả nợ cho con trai, đêm đó ngủ ngoài hiên chùa",
  "Con dâu giấu sổ đỏ vào gối, bà cụ lặng lẽ đổi khóa cửa nhà",
];

/** Những thứ AI dựng sẵn từ ý tưởng (chỉ để thông tin). */
export const AI_PREPARES: readonly { title: string; hint: string }[] = [
  { title: "Nhân vật và quan hệ", hint: "Người chính, người thân, người đối lập" },
  { title: "Bối cảnh và luật kênh", hint: "Nơi chốn, thời gian, điều không được viết" },
  { title: "Tuyến truyện và giọng văn", hint: "Mạch chính, nhịp từng chương, cách kể" },
  { title: "Dàn ý chương đầu", hint: "Mỗi chương một dòng tóm tắt, chờ bạn duyệt" },
];
