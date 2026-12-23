import { FootballTopic } from "../enums/FootballTopic.enum";

/** Chỉ các cụm chỉ việc đã hoàn tất mới được coi là chính thức. */
export const COMPLETION_WORDS: readonly string[] = [
  "chính thức (?:gia nhập|ký|chiêu mộ|cập bến|chuyển đến|chuyển tới|đầu quân|sở hữu|mua đứt|bổ nhiệm|sa thải|chia tay|trở lại)", "ký hợp đồng",
  "completes? (?:\\w+ )?(?:signing|move|transfer)", "completed (?:\\w+ )?(?:signing|move|transfer)", "re-signs?", "signs? for", "has signed", "have signed", "signed for",
  "officially (?:joins?|signs?)", "confirms? (?:the )?(?:signing|appointment|departure)", "announces? (?:the )?(?:signing|appointment)",
];

/** Động từ di chuyển; chỉ là chuyển nhượng khi ngay sau là tên đội. */
export const MOVE_WORDS: readonly string[] = ["đến", "tới", "về", "trở lại", "returns? to"];

/** Động từ thắng: chủ thể đứng trước thắng đối tượng đứng sau. */
export const WIN_WORDS: readonly string[] = ["(?<!bàn )thắng", "đánh bại", "beats?", "wins?", "won"];
/** Động từ thua: chủ thể đứng trước thua đối tượng đứng sau. */
export const LOSS_WORDS: readonly string[] = ["thua", "loses?", "lost"];

/** Mã giải đấu và các cách gọi; hai tin khác giải là hai sự kiện. */
export const COMPETITION_WORDS: Readonly<Record<string, readonly string[]>> = {
  "world-cup": ["world cup"],
  "la-liga": ["la liga", "laliga"],
  "copa-del-rey": ["cúp nhà vua", "copa del rey"],
  "v-league": ["v-league", "vleague"],
  "premier-league": ["ngoại hạng anh", "premier league"],
  "super-cup": ["super cup", "supercoppa", "siêu cúp", "siêu cup"],
  "champions-league": ["champions league", "cúp c1"],
  "league-cup": ["cúp liên đoàn", "league cup", "efl trophy"],
  "fa-cup": ["fa cup", "cúp fa"],
};

/** Loại sự kiện hiếm tới mức một điểm neo là đủ để coi hai tin là một. */
export const SPECIFIC_TOPICS: readonly FootballTopic[] = [FootballTopic.VERDICT, FootballTopic.APPEAL, FootballTopic.SACKING, FootballTopic.APPOINTMENT, FootballTopic.DRAW];

/** Bài danh sách và chuyện bên lề, xếp sau tin chuyên môn. */
export const SIDELINE_WORDS: readonly string[] = [
  "50 best", "100 best", "top \\d+", "ranked", "quiz", "bạn gái", "đám cưới", "nghỉ dưỡng", "chế ảnh", "girlfriend", "wedding", "holiday",
];

/** Chuyện không đem ra làm hài: cái chết, tấn công tình dục, chấn thương nặng, miệt thị. */
export const SENSITIVE_WORDS: readonly string[] = [
  "chết", "qua đời", "tử vong", "án mạng", "giết", "tình dục", "hiếp dâm", "hành hung", "đột quỵ", "ung thư", "đứt dây chằng", "chấn thương nặng", "gãy chân", "phẫu thuật",
  "phân biệt chủng tộc", "miệt thị", "khỉ", "dies", "died", "death", "killed", "homicide", "sexual", "rape", "assault", "cancer", "surgery", "acl", "broken leg", "racism", "racist", "abuse",
];

/** Đội lớn được khán giả Việt theo dõi nhiều. */
export const BIG_TEAMS: readonly string[] = ["man-utd", "man-city", "arsenal", "liverpool", "chelsea", "real-madrid", "barcelona"];

/** Đội tuyển Việt Nam và các đội V-League. */
export const LOCAL_TEAMS: readonly string[] = ["viet-nam", "hagl", "cahn", "ha-noi", "nam-dinh", "ha-tinh", "ninh-binh", "the-cong"];
