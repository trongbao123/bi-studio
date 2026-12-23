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

/** Bài danh sách và chuyện bên lề, xếp sau tin chuyên môn. */
export const SIDELINE_WORDS: readonly string[] = [
  "50 best", "100 best", "top \\d+", "ranked", "quiz", "bạn gái", "đám cưới", "nghỉ dưỡng", "chế ảnh", "girlfriend", "wedding", "holiday",
];

/**
 * Lưới thô chặn chuyện không đem ra làm hài.
 *
 * @remarks Không phải chốt cuối: lượt AI biên tập ở lát 4 mới phán độ nhạy cảm.
 */
export const SENSITIVE_WORDS: readonly string[] = [
  "chết", "qua đời", "tử vong", "đột tử", "tự tử", "tai nạn", "án mạng", "giết", "tình dục", "hiếp dâm", "hành hung", "bạo hành", "sảy thai", "đột quỵ", "ung thư", "đứt dây chằng",
  "chấn thương nặng", "gãy chân", "phẫu thuật", "phân biệt chủng tộc", "đồng tính", "miệt thị", "khỉ", "dies", "died", "death", "killed", "homicide", "stabbed", "cardiac arrest",
  "sexual", "rape", "assault", "cancer", "surgery", "acl", "broken leg", "racism", "racist", "abuse",
];

/** Đội lớn được khán giả Việt theo dõi nhiều. */
export const BIG_TEAMS: readonly string[] = ["man-utd", "man-city", "arsenal", "liverpool", "chelsea", "real-madrid", "barcelona"];

/** Đội tuyển Việt Nam và các đội V-League. */
export const LOCAL_TEAMS: readonly string[] = ["viet-nam", "hagl", "cahn", "ha-noi", "nam-dinh", "ha-tinh", "ninh-binh", "the-cong"];
