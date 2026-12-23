/** Tít khối tỉ số ngoài Ngoại hạng Anh đã được hai báo nêu khớp. */
export const CONFIRMED_TITLE = "Kết quả đã xác nhận";
/** Số tên báo độc lập tối thiểu để nêu một tỉ số. */
export const MIN_SCORE_SOURCES = 2;
/** Số bàn lớn hơn mức này không phải tỉ số một trận. */
export const MAX_MATCH_GOALS = 20;
/** Số ký tự đầu thân bài dùng để biết bài nói về trận nào, giải nào, lứa nào. */
export const SCORE_LEAD_CHARS = 600;
/** Giờ UTC đại diện cho một ngày đá, tức 12:00 giờ VN; không phải giờ bóng lăn. */
export const MATCH_DAY_UTC_HOUR = 5;

/** Tên địa danh chỉ được hiểu là đội khi đứng trong câu nêu tỉ số. */
export const SCORE_CITY_ALIASES: Readonly<Record<string, readonly string[]>> = {
  "da-nang": ["Đà Nẵng"],
  "thanh-hoa": ["Thanh Hóa", "Thanh Hoá"],
  "hai-phong": ["Hải Phòng"],
  "bac-ninh": ["Bắc Ninh"],
  "dong-nai": [String.raw`TP\.? ?Đồng Nai`, "Đồng Nai"],
  "ha-noi": ["Hà Nội"],
};

/** Hai con số của một tỉ số, không phải ngày, sơ đồ hay số người. */
export const SCORE = String.raw`(?<![\p{N}.\-–/:+])(?<left>\d{1,2})\s?[-–]\s?(?<right>\d{1,2})(?![\p{N}\-–/]|\.\d|\s*(?:tân binh|cầu thủ|bản hợp đồng))`;
/** Động từ tiếng Việt: đội đứng trước thắng. */
export const WIN_VI = "giành chiến thắng|giành thắng lợi|có chiến thắng|chiến thắng|đánh bại|vượt qua|đè bẹp|thắng|hạ";
/** Động từ tiếng Việt: đội đứng trước thua. */
export const LOSE_VI = "nhận thất bại|chịu thất bại|để thua|thất bại|thua trận|thua";
/** Động từ tiếng Việt: hai đội hòa. */
export const DRAW_VI = "cầm hòa|cầm hoà|chia điểm|hòa|hoà";
/** Chữ được phép chen giữa động từ và phần sau. */
export const ADVERB = String.raw`(?:\s+(?:sít sao|đậm|nhẹ|nghẹt thở|kịch tính|dễ dàng|chung cuộc|thuyết phục|ngược|cách biệt|trận))*`;
/** Chữ được phép đứng ngay trước tên đội. */
export const BEFORE_TEAM = String.raw`(?:(?:đội đầu bảng|đội chót bảng|đội khách|đội|CLB|chủ nhà|chủ sân|đối thủ|ông lớn|đại diện|the|holders|champions|rivals|10-man|nine-man)\s+)*`;
/** Đội thứ hai, đứng sau động từ hay giới từ. */
export const TEAM_B = String.raw`\s+${BEFORE_TEAM}§(?<b>\d+)`;
/** Cụm "với tỷ số" đứng trước con số. */
export const STATED = String.raw`(?:\s+(?:với )?(?:tỷ|tỉ) số)?`;
/** Động từ tiếng Anh: đội đứng trước thắng. */
export const EN_BEAT = "beat|beats|defeated|defeats|thumped|edged|hammered|crushed|saw off";
/** Động từ tiếng Anh: đội đứng trước thua. */
export const EN_LOST = "lost to|lose to|loses to|were beaten by|was beaten by";
/** Động từ tiếng Anh: hai đội hòa. */
export const EN_DREW = "drew with|draws with";
/** Danh từ tiếng Anh cho trận thắng. */
export const EN_WIN_NOUNS = "win|victory";
/** Danh từ tiếng Anh cho trận thua. */
export const EN_LOSS_NOUNS = "loss|defeat";
/** Danh từ tiếng Anh cho trận hòa. */
export const EN_DRAW_NOUNS = "draw|stalemate";

/** Chủ ngữ đứng ngay trước động từ. */
export const SUBJECT_BEFORE =
  /§(\d+)(?:'s)?\s*(?:(?:đã|vừa|cũng|mới|phải|giành|nhận|có|chịu|để|bất ngờ|tiếp tục|được|have|has|had|also|then|fell to|slumped to|suffered|a|an|the|their|its|topsy-turvy|stunning|thrilling|dramatic)\s+)*$/iu;
/** Chữ trước tên đội cho thấy đội đó không phải chủ ngữ. */
export const NOT_SUBJECT = /(?<!\p{L})(?:của|gặp|trước|với|hơn|và|cùng|hạ|thắng|thua|hòa|to|over|against|of|and)\s+(?:(?:CLB|đội)\s+)?$/iu;
/** Câu mở đầu bằng kết quả, chủ ngữ nói sau. */
export const SUBJECT_LATER_LEAD = /^(?:[^§,]{0,40},\s*)?(?:(?:trận|với|nhờ)\s+)?$/iu;
/** Chủ ngữ nói sau kết quả. */
export const SUBJECT_LATER = new RegExp(String.raw`^[^§,]{0,70}?(?:,\s*|\s(?:giúp|khiến|đẩy)\s+)${BEFORE_TEAM}§(\d+)`, "u");

/** Câu có nói tới loạt luân lưu. */
export const SHOOTOUT = /luân lưu|on penalties|penalt(?:y|ies) shoot|shoot-?out|on pens/iu;
/** Luân lưu đứng ngay sau tỉ số. */
export const SHOOTOUT_AFTER = /^\s*(?:(?:ở|trên|on|in)\s+)?(?:(?:loạt|chấm|a|the)\s+)?(?:luân lưu|penalties|pens|penalty shoot-?out|shoot-?out)/iu;
/** Luân lưu đứng ngay trước tỉ số. */
export const SHOOTOUT_BEFORE = /(?:luân lưu|on penalties|shoot-?out)\s+(?:với (?:tỷ|tỉ) số\s+)?$/iu;
/** Tỉ số hòa của trận đi kèm loạt luân lưu trong cùng câu. */
export const LEVEL_SCORE = /(?<![\p{N}\-–])(\d{1,2})\s?[-–]\s?\1(?![\p{N}\-–])/u;

/** Câu không nói về tỉ số chung cuộc của trận đang đưa: đoán trước, hiệp một, hai lượt, trận cũ. */
export const UNUSABLE_SENTENCE: readonly RegExp[] = [
  /(?<!\p{L})(?:dự đoán|nhận định|kèo|tỷ lệ cược|nếu|sẽ|có thể|kỳ vọng|mục tiêu|hy vọng|predict\w*|preview|odds|if|would|could|might|should|will|hop(?:e|es|ing))(?!\p{L})/iu,
  /(?<!\p{L})(?:hiệp (?:một|1|đầu)|giờ nghỉ|nghỉ giữa|half[- ]?time|first half|at the (?:break|interval))(?!\p{L})/iu,
  /tổng (?:tỷ|tỉ) số|sau hai lượt|aggregate|(?<!\p{L})agg(?!\p{L})|(?:first|1st)[- ]leg|(?:trận|tại|ở) lượt đi(?!\s+(?:V-League|LPBank|mùa|giải))/iu,
  /(?<!\p{L})(?:trước đó|trước đây|mùa (?:trước|giải trước|ngoái)|vòng trước|lần (?:gần nhất|chạm trán|gặp)|lượt trận trước|tuần trước|cuối tuần|tháng (?:trước|\d)|năm (?:ngoái|trước|\d{4})|từng|hồi|lịch sử đối đầu|last (?:season|month|year|week|time|meeting|may)|previous\w*|earlier|back in|since|in (?:january|february|march|april|may|june|july|august|september|october|november|december))(?!\p{L})/iu,
];

/** Đội trẻ, futsal, bóng đá sinh viên: cùng tên đội nhưng là trận khác. */
export const OTHER_SQUAD = /(?<!\p{L})(?:U\.?-?\d{2}|under-\d{2}|youth|youngsters|academy|đội trẻ|giải trẻ|futsal|sinh viên)(?!\p{L})/iu;
/** Bóng đá nữ. */
export const WOMEN_MATCH = /(?<!\p{L})(?:(?:bóng đá|đội|tuyển|CLB|giải) nữ|các cô gái|WSL|women\w*|lionesses)(?!\p{L})/iu;
/** Tít của bài đoán trước trận. */
export const PREVIEW_TITLE = /dự đoán|nhận định|soi kèo|prediction|preview/iu;

/** Ngày viết bằng số trong câu. */
export const DATE_LIKE =
  /(?<![\p{N}./])\d{1,2}[/.]\d{1,2}(?![\p{N}/]|\.\d)|(?:ngày|tối|sáng|chiều|đêm|trưa|khuya|hôm)\s+\d{1,2}-\d{1,2}(?![\p{N}-])/iu;
/** Chữ chỉ ngày đăng bài. */
export const SAME_DAY = /(?<!\p{L})(?:(?:sáng|trưa|chiều|tối) nay|hôm nay|tonight)(?!\p{L})/iu;
/** Chữ chỉ hôm trước ngày đăng bài. */
export const DAY_BEFORE = /(?<!\p{L})(?:(?:tối|đêm|chiều) qua|hôm qua|last night|yesterday)(?!\p{L})/iu;
/** Thứ trong tuần của báo tiếng Anh. */
export const ON_WEEKDAY = /(?<!\p{L})on (Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)(?!\p{L})/u;
/** Thứ tự ngày trong tuần theo `Date#getUTCDay`. */
export const WEEKDAYS: readonly string[] = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Câu dẫn nguồn một hãng tin hoặc một báo khác. */
export const QUOTED_AGENCY = /(?:(?<!\p{L})(?:theo|nguồn:?|dịch từ|according to)\s+(?:hãng (?:tin )?)?|\()(Reuters|AFP|AP|PA Media|DPA|Xinhua|ESPN|BBC|Marca|Goal)(?!\p{L})/iu;

/** Manh mối đội nhà: nhóm 1 là đội đá trên sân mình. */
export const HOME_CUES: readonly RegExp[] = [
  /chủ nhà (?:(?:CLB|đội) )?§(\d+)/iu,
  /^[^§]*§(\d+)[^§]{0,40}?trên sân nhà/iu,
  /sân nhà,\s*(?:(?:CLB|đội) )?§(\d+)/iu,
  /trên sân (?:của )?(?:(?:CLB|đội) )?§(\d+)/iu,
  /(?<!\p{L})(?:win|won|defeat|loss|lost|beaten|victory)[^§]{0,25}?(?<!\p{L})at §(\d+)/iu,
];
/** Đội đứng trước "at home to" là đội nhà. */
export const AT_HOME_TO = /§(\d+)[^§]{0,40}?at home to/iu;

/** Tên giải theo chữ trong bài; cúp xếp trước giải vô địch vì bài về cúp hay nhắc cả giải. */
export const COMPETITIONS: readonly (readonly [RegExp, string])[] = [
  [/Supercoppa|Italian Super Cup|Siêu (?:cúp|cup) (?:Italy|Italia)/iu, "Siêu cúp Italy"],
  [/Siêu (?:cúp|cup) (?:Saudi|Arab Saudi|Ả Rập)|Saudi Super Cup/iu, "Siêu cúp Saudi Arabia"],
  [/Champions League/iu, "Champions League"],
  [/Europa League/iu, "Europa League"],
  [/Cúp Quốc gia/iu, "Cúp Quốc gia"],
  [/FA Cup/u, "FA Cup"],
  [/EFL Cup|Carabao|League Cup|Cúp Liên đoàn/iu, "Cúp Liên đoàn Anh"],
  [/Copa del Rey|Cúp Nhà vua/iu, "Cúp Nhà vua Tây Ban Nha"],
  [/Coppa Italia/iu, "Coppa Italia"],
  [/V-?League/iu, "V-League"],
  [/hạng Nhất/iu, "Hạng Nhất Việt Nam"],
  [/Ngoại hạng Anh|Premier League/iu, "Ngoại hạng Anh"],
  [/La ?Liga/iu, "La Liga"],
  [/Serie A(?!\p{L})/u, "Serie A"],
  [/Bundesliga/iu, "Bundesliga"],
  [/Ligue 1/iu, "Ligue 1"],
];
