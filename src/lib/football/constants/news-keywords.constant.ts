import { FootballTopic } from "../enums/FootballTopic.enum";

/** Môn khác: có trong tiêu đề là loại. */
export const OTHER_SPORT_WORDS: readonly string[] = [
  "cờ vua", "cờ tướng", "cờ chớp", "cờ vây", "kỳ thủ", "kiện tướng", "chess", "bóng chuyền", "bóng bàn", "bóng rổ", "cầu lông", "quần vợt", "tay vợt", "tennis",
  "golf", "golfer", "pickleball", "võ sĩ", "mma", "quyền anh", "boxing", "judo", "taekwondo", "karate", "marathon", "pacer", "giải chạy", "điền kinh", "bơi lội",
  "kình ngư", "cử tạ", "đua xe", "tay đua", "f1", "đua ngựa", "billiards", "bida", "esports", "futsal", "paralympic", "cricket", "rugby",
  "carlsen", "sinner", "alcaraz", "djokovic", "nadal", "zverev",
];

/** Dấu hiệu bóng đá trong feed thể thao chung. */
export const FOOTBALL_WORDS: readonly string[] = [
  "bóng đá", "cầu thủ", "bàn thắng", "ghi bàn", "sân bóng", "thủ môn", "tiền đạo", "tiền vệ", "hậu vệ", "trung vệ", "v-league", "vleague", "ngoại hạng",
  "premier league", "la liga", "serie a", "bundesliga", "ligue 1", "champions league", "europa league", "conference league", "world cup", "euro 20\\d\\d",
  "asian cup", "aff cup", "asean cup", "fifa", "uefa", "afc", "vff", "concacaf", "copa", "siêu cúp", "cúp c1", "chuyển nhượng", "phản lưới", "phạt đền",
  "thẻ đỏ", "tuyển việt nam", "u\\.?1[79]", "u\\.?2[0-3]", "football", "soccer", "messi", "ronaldo", "mbappe", "haaland", "yamal", "neymar", "maradona",
];

/** Bài không phải tin: dự đoán, mời đăng ký, đố vui. */
export const NOISE_WORDS: readonly string[] = [
  "dự đoán tỷ số", "dự đoán tỉ số", "dự đoán kết quả", "^nhận định", "soi kèo", "sign up", "newsletter", "quiz", "quizzes", "who am i", "football daily", "football weekly", "podcast", "in pictures", "team of the week",
];

/** Từ khoá Việt và Anh của từng loại sự kiện. */
export const TOPIC_WORDS: Readonly<Record<FootballTopic, readonly string[]>> = {
  [FootballTopic.TRANSFER]: [
    "chiêu mộ", "chuyển nhượng", "gia nhập", "ký", "đàm phán", "mua", "hỏi mua", "cho mượn", "theo dạng tự do", "joins?", "rejoins?", "re-signs?", "signs?", "signing", "transfer", "move for",
    "consider move", "deal", "loan", "bid", "gossip", "wants?",
  ],
  [FootballTopic.VERDICT]: ["án", "tù", "kết án", "tuyên", "guilty", "convicted", "conviction", "sentences?", "sentenced", "prison", "court"],
  [FootballTopic.SACKING]: ["sa thải", "sacks?", "sacked", "sacking"],
  [FootballTopic.APPOINTMENT]: ["bổ nhiệm", "appoints?", "appointed", "appointing"],
  [FootballTopic.INJURY]: ["chấn thương", "injury", "injured", "hamstring"],
  [FootballTopic.RESULT]: ["(?<!bàn )thắng","thua", "hòa", "hoà", "đánh bại", "hạ", "beats?", "wins?", "won", "loses?", "lost", "loss", "defeat", "draw", "glory"],
  [FootballTopic.APPEAL]: ["cáo buộc", "kháng cáo", "phán quyết", "appeal", "verdict", "charges"],
  [FootballTopic.DRAW]: ["bốc thăm", "draw ceremony"],
};

/** Dấu hiệu còn là tin đồn hoặc đang thương lượng; thắng mọi dấu hiệu hoàn tất. */
export const RUMOUR_WORDS: readonly string[] = [
  "có thể", "sắp", "tin đồn", "muốn", "cân nhắc", "chưa", "dự kiến", "hỏi mua", "đàm phán", "đề nghị", "mục tiêu", "rumou?rs?", "gossip", "could", "may", "might", "set to", "consider",
  "wants?", "close to", "bid", "talks", "offer", "to (?:join|sign|rejoin)", "reportedly", "verbally",
];

/** Dấu hiệu tin bóng đá nữ. */
export const WOMEN_WORDS: readonly string[] = ["nữ", "women", "wsl", "female"];

/** Từ không mang nghĩa phân biệt sự kiện khi so hai tiêu đề. */
export const TITLE_STOPWORDS: readonly string[] = ["của", "và", "ở", "với", "cho", "trong", "là", "các", "một", "vì", "sao", "sang", "the", "a", "to", "of", "for", "in", "on", "at", "and"];

/** Chữ viết hoa không dấu nhưng không phải tên riêng. */
export const NAME_STOPWORDS: readonly string[] = [
  "nam", "anh", "sau", "khi", "trong", "theo", "tin", "xem", "hai", "cao", "tranh", "thua", "lan", "tay", "sinh", "cha", "chi", "man",
  "the", "why", "how", "what", "who", "after", "are", "six", "one", "can", "will", "new", "january", "transfer", "sources", "source", "england", "english",
  "premier", "league", "cup", "world", "champions", "europa", "city", "united", "football", "soccer", "women", "men", "season", "news", "live", "var", "review",
  "fans", "coach", "manager", "club", "court", "members", "medical", "this", "that", "his", "her", "their", "with", "from", "for", "has", "have",
];
