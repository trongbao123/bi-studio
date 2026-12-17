import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { PROMPT_DB_KEY_PREFIX } from "@/lib/prompts/constants/prompt-pack.constant";

/** Video đối thủ phải dài ít nhất ngần này phút. */
export const RIVAL_MIN_DURATION_MINUTES = 60;

/** Số video đối thủ giữ lại sau khi xếp hạng. */
export const RIVAL_TOP_COUNT = 12;

/** Số video xem trước nhất được tải phụ đề để xếp hạng theo độ mới. */
export const RIVAL_SHORTLIST_COUNT = 24;

/** Video đăng trong ngần này tháng được ưu tiên. */
export const RIVAL_RECENT_MONTHS = 12;

/** Số video lấy từ trang video của mỗi kênh đối thủ. */
export const RIVAL_CHANNEL_LISTING_COUNT = 30;

/** Số video lấy từ mỗi từ khoá tìm kiếm. */
export const RIVAL_SEARCH_COUNT = 10;

/** Trần tổng số từ của khoá life.rival_samples. */
export const RIVAL_SAMPLE_WORD_TOTAL = 1500;

/** Trần số từ của một mẫu mở đầu. */
export const RIVAL_OPENING_SAMPLE_WORDS = 180;

/** Trần số từ của mẫu thân truyện. */
export const RIVAL_BODY_SAMPLE_WORDS = 380;

/** Trần số từ của mẫu mời giữa truyện. */
export const RIVAL_CTA_SAMPLE_WORDS = 140;

/** Mẫu thân truyện lấy từ điểm này của video (tỉ lệ thời lượng). */
export const RIVAL_BODY_START_RATIO = 0.3;

/** Đoạn mời giữa truyện chỉ tính trong khoảng này của video (tỉ lệ thời lượng). */
export const RIVAL_CTA_RANGE = { from: 0.1, to: 0.9 } as const;

/** Số giây đầu để đo ngôi kể "đầu bài". */
export const RIVAL_EARLY_SECONDS = 180;

/** Số mốc CTA tối đa ghi lại cho mỗi video. */
export const RIVAL_CTA_MARKS_LIMIT = 6;

/** Số cue tối đa lùi/tiến để căn đầu mẫu vào đầu câu. */
export const RIVAL_SENTENCE_SEEK_CUES = 10;

/** Số video có phụ đề tối thiểu để dám ghi đè mẫu. */
export const RIVAL_MIN_MEASURED = 4;

/** Số bản mẫu cũ giữ để hoàn tác. */
export const RIVAL_SAMPLE_HISTORY_LIMIT = 3;

/** Mili giây mỗi tháng (xấp xỉ 30 ngày) để tính độ mới. */
export const RIVAL_MONTH_MS = 30 * 24 * 60 * 60 * 1000;

/** Hệ số làm tròn một chữ số thập phân. */
export const RIVAL_DECIMAL_FACTOR = 10;

/** Số giây mỗi phút. */
export const RIVAL_SECONDS_PER_MINUTE = 60;

/** Khoá app_settings: danh sách kênh đối thủ. */
export const RIVAL_CHANNELS_KEY = "life_rival_channels_v1";

/** Khoá app_settings: số đo các video đã gom lần gần nhất. */
export const RIVAL_MEASURE_KEY = "life_rival_measure_v1";

/** Khoá app_settings: lịch sử mẫu để hoàn tác. */
export const RIVAL_SAMPLES_HISTORY_KEY = "life_rival_samples_history_v1";

/** Khoá app_settings mà prompt pack đọc mẫu đối thủ. */
export const RIVAL_SAMPLES_DB_KEY = `${PROMPT_DB_KEY_PREFIX}${LifePromptKey.RivalSamples}`;

/** Biến môi trường trỏ tới file seed kênh đối thủ (chỉ đọc trên máy local). */
export const RIVAL_SEED_FILE_ENV = "LIFE_RIVAL_SEED_FILE";

/** Đường dẫn mặc định của file seed private, tính từ thư mục nhà. */
export const RIVAL_SEED_FILE_DEFAULT = ".bi-studio-private/docs/life-rival-style/seed-videos.txt";

/** Một dòng seed: id|tên kênh|https://www.youtube.com/channel/<id>|... */
export const RIVAL_SEED_LINE = /^[^|]+\|([^|]+)\|https:\/\/www\.youtube\.com\/channel\/([\w-]+)\|/u;

/** Ngôi nhất: "tôi" đứng riêng thành từ. */
export const RIVAL_FIRST_PERSON = /(?<!\p{L})tôi(?!\p{L})/giu;

/** Ngôi ba: "bà/ông" liền một Tên viết hoa. */
export const RIVAL_THIRD_PERSON = /(?<![\p{L}\p{M}])(?:[Bb]à|[Ôô]ng)\s+\p{Lu}[\p{Ll}\p{M}]*(?![\p{L}\p{M}])/gu;

/** Gọi khán giả kiểu "quý vị". */
export const RIVAL_QUY_VI = /(?<!\p{L})quý\s+(?:vị|cô\s+chú|thính\s+giả)(?!\p{L})/giu;

/** Gọi khán giả kiểu "cô bác". */
export const RIVAL_CO_BAC = /(?<!\p{L})(?:cô\s+bác|các\s+bác)(?!\p{L})/giu;

/** Lời chào kênh. */
export const RIVAL_GREETING = /(?<!\p{L})(?:(?:xin\s+)?chào\s+(?:mừng\s+)?(?:quý|các)|mến\s+chào|kính\s+chào|đang\s+lắng\s+nghe|mời\s+quý\s+vị)/iu;

/** Lời kêu gọi đăng ký, bấm like, bật chuông. */
export const RIVAL_CTA_PHRASE = /(?<!\p{L})(?:đăng\s+ký|bấm\s+like|nhấn\s+like|chia\s+sẻ\s+video|bật\s+chuông|để\s+lại\s+bình\s+luận)(?!\p{L})/iu;

/** Động từ nói gắt kèm dấu hai chấm mở thoại. */
export const RIVAL_SPEECH_VERB = /(?<!\p{L})(?:nói|quát|hét|mắng|gào|thét)\s*:/iu;

/** Câu mở là lệnh gắt gọi thẳng người nghe, không có dấu ngoặc (phụ đề tự động): "Bà ký ngay…", "Mẹ bán đi…". */
export const RIVAL_COMMAND_OPENING = /^\s*(?:bà|mẹ|ông|bố|con|anh|chị|cô)\s+(?:ký|cút|biến|dọn|bán|im|ra)\s+(?:ngay|đi)(?!\p{L})/iu;

/** Từ nêu câu hỏi khi phụ đề tự động không có dấu "?". */
export const RIVAL_QUESTION_WORD = /(?<!\p{L})liệu(?!\p{L})/iu;

/** Câu tóm việc sốc kèm câu dẫn "mọi chuyện bắt đầu". */
export const RIVAL_SHOCK_PHRASE = /(?<!\p{L})(?:vậy\s+điều\s+gì|mọi\s+chuyện\s+(?:bắt\s+đầu|khởi\s+đầu)|chuyện\s+bắt\s+đầu\s+từ)/iu;

/** Lời mời nghe câu chuyện của kiểu suy ngẫm. */
export const RIVAL_REFLECTION_PHRASE = /(?<!\p{L})mời\s+quý\s+vị\s+(?:cùng\s+)?lắng\s+nghe\s+câu\s+chuyện/iu;

/** Dấu kết câu. */
export const RIVAL_SENTENCE_END = /[.!?…]["”»)]?$/u;

/** Nhãn tiếng Việt của sáu loại mẫu trong khoá life.rival_samples, theo RIVAL_SAMPLE_ORDER. */
export const RIVAL_SAMPLE_LABELS: Readonly<Record<string, string>> = {
  RIVAL_QUOTE: "Mở bằng thoại gắt",
  RIVAL_CHANNEL_QUESTION: "Chào kênh + câu hỏi khán giả",
  RIVAL_SHOCK_SUMMARY: "Tóm việc sốc rồi “mọi chuyện bắt đầu”",
  RIVAL_REFLECTION: "Suy ngẫm tuổi già rồi mời nghe",
  BODY: "Thân truyện",
  BODY_CTA: "Mời giữa truyện",
};

/** Nhãn ngôi kể. */
export const RIVAL_NARRATION_LABELS: Readonly<Record<string, string>> = { FIRST: "Ngôi nhất (tôi)", THIRD: "Ngôi ba (bà/ông Tên)" };

/** Nhãn khi video không khớp kiểu mở nào. */
export const RIVAL_NO_OPENING_LABEL = "Khác";

/** Liên kết xem video trên YouTube. */
export const RIVAL_WATCH_URL = "https://www.youtube.com/watch?v=";

/** URL trang video của kênh xếp theo phổ biến nhất: video cũ nhiều view không rơi khỏi cửa sổ quét như khi xếp theo mới nhất. */
export const RIVAL_CHANNEL_POPULAR_QUERY = "videos?view=0&sort=p";

/** Dấu hiệu ngách tuổi già/gia đình ở tiêu đề hoặc mô tả; video không khớp từ nào thì không vào danh sách tự gom. */
export const RIVAL_NICHE_INCLUDE_TERMS: readonly string[] = [
  "tuổi già", "tuổi xế chiều", "về già", "dưỡng già", "người già", "lương hưu", "sổ đỏ", "mẹ chồng", "con dâu", "con rể", "nàng dâu",
  "con trai", "con gái", "con cái", "cha mẹ", "bố mẹ", "bà", "ông", "cụ", "mẹ", "gánh nặng", "di chúc", "thừa kế", "căn nhà", "tiền phòng thân",
];

/** Từ báo hiệu thể loại lạc ngách (ngôn tình, thiếu nhi, ru ngủ, hình sự, trinh thám); khớp là loại, kể cả khi có từ ngách. */
export const RIVAL_NICHE_EXCLUDE_TERMS: readonly string[] = [
  "ngôn tình", "tổng tài", "thiếu nhi", "cổ tích", "ru ngủ", "nghe là ngủ", "dễ ngủ", "hình sự", "trinh thám", "vụ án", "ma quái", "truyện ma", "kinh dị", "tiên hiệp", "trọng sinh",
];

/** Một dòng video seed: id|kênh|url|view|thời lượng|ngày|tiêu đề. */
export const RIVAL_SEED_VIDEO_LINE = /^([\w-]{11})\|[^|]+\|https:\/\/www\.youtube\.com\/channel\/([\w-]+)\|(\d+)\|([\d:]+)\|\d{8}\|(.+)$/u;

/** Tên truyện dự phòng khi hồ sơ chưa có tên hợp lệ: chủ đề chung của kênh, khác mọi tiêu đề video. */
export const LIFE_STORY_NAME_FALLBACK = "Chuyện tuổi già, giữ tình thân";

/** Số chữ tối thiểu của tên truyện. */
export const LIFE_STORY_NAME_MIN_WORDS = 3;

/** Số chữ tối đa của tên truyện. */
export const LIFE_STORY_NAME_MAX_WORDS = 9;

/** Số chữ liên tiếp trùng tiêu đề video còn được phép; từ chữ thứ 5 là đọc lại tiêu đề. */
export const LIFE_TITLE_MAX_SHARED_WORDS = 4;

/** Độ dài tối đa của tên truyện Architect sinh, tính theo ký tự. */
export const LIFE_STORY_NAME_MAX_CHARS = 90;

/** Số câu đầu (không tính câu chào kênh hoặc mời nghe) phải nói bằng lời thường ai làm gì với ai. */
export const LIFE_HOOK_SENTENCES = 3;
