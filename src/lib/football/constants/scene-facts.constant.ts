import { FootballSceneKind } from "../enums/FootballSceneKind.enum";

/** Con số đáng đưa lên hình, xếp theo độ ưu tiên đơn vị; nhóm 1 là số, nhóm 2 là đơn vị. */
export const FIGURE_PATTERNS: readonly RegExp[] = [
  /((?:hơn |gần |khoảng )?\d+(?:[.,]\d+)?(?: đến \d+(?:[.,]\d+)?)?) (triệu bảng|triệu euro|triệu đô la|triệu đô|tỷ đồng)/u,
  /((?:hơn |gần |khoảng )?\d+(?:[.,]\d+)?) (triệu người xem)/u,
  /((?:hơn |gần |khoảng )?\d+(?: đến \d+)?) (năm tù|quy định|cáo buộc|chức vô địch)/u,
  /((?:hơn |gần |khoảng )?\d+(?:[.,]\d+)?(?: trong \d+)?) (điểm cách biệt|trận liền không biết thắng|trận liền|điểm|bàn|trận|đội|bảng)(?!\p{L})/u,
];

/** Ngày và tháng được đọc trong câu; nhóm 1 là ngày, 2 là tháng, 3 là năm. */
export const DATE_PATTERN = /(?:ngày|hôm) (\d{1,2})(?: và \d{1,2})? tháng (\d{1,2})(?: năm (\d{4}))?/iu;
/** Đổi thứ hạng: "từ 107 lên 99". */
export const RANK_PATTERN = /từ (\d{1,3}) (?:lên|xuống) (\d{1,3})(?!\d|[.,]\d)/u;
/** Câu trích ngắn trong ngoặc kép. */
export const QUOTE_PATTERN = /["“]([^"“”]{3,50})["”]/u;

/** Câu phủ định thì không suy ra hướng chuyển nhượng. */
export const NEGATION_PATTERN = /(?<!\p{L})(không|chẳng|phủ nhận|bác bỏ|từ chối)(?!\p{L})/iu;
/** Rời đội A sang đội B. */
export const ROUTE_PATTERN = /(?<!\p{L})rời ([^,.;]{0,40}?) (?:để )?sang ([^,.;]{0,40})/iu;
/** Đến đội đứng sau cụm này. */
export const ARRIVAL_PATTERN = /(?<!\p{L})(?:trở lại|ký lại với|gia nhập|cập bến|đầu quân cho) ([^,.;]{0,30})/iu;
/** Đội đứng trước cụm này là bên muốn có cầu thủ. */
export const INTEREST_PATTERN = /(?<!\p{L})(?:chiêu mộ|quan tâm|để mắt|mục tiêu|đua giành|ký lại với|ký hợp đồng với)(?!\p{L})/iu;
/** Chỉ nói rời đội. */
export const DEPARTURE_PATTERN = /(?<!\p{L})rời ([^,.;]{0,30})/iu;

/** Chủ đề nhận theo từ khoá, xếp theo độ ưu tiên. */
export const TOPIC_PATTERNS: readonly (readonly [FootballSceneKind, RegExp])[] = [
  [FootballSceneKind.GAVEL, /tòa án|toà án|phiên tòa|phán quyết|kết tội|kháng cáo|mức án|bị cáo|điều trần|xử thua/iu],
  [FootballSceneKind.MEDICAL, /chấn thương|bác sĩ|y tế|phẫu thuật/iu],
  [FootballSceneKind.TROPHY, /siêu cúp|đăng quang|lên ngôi|(?<!đương kim )(?:chức )?vô địch(?! nữ)|danh hiệu|nâng cúp|olimpia|cúp/iu],
  [FootballSceneKind.BENCH, /huấn luyện viên|(?<!\p{L})HLV(?!\p{L})|sa thải|bổ nhiệm|thuyền trưởng|chiến lược gia/iu],
  [FootballSceneKind.PITCH, /phút \d+|hiệp (?:một|hai)|dứt điểm|đá phạt|phản lưới|ghi bàn|cú đúp|cứu thua|đánh bại|(?<!\p{L})(?:thắng|hạ|thua|trận|vòng tròn)(?!\p{L})/iu],
];

/** Hình không mang thông tin, dùng khi không chắc. */
export const NEUTRAL_KINDS: readonly FootballSceneKind[] = [FootballSceneKind.BALL, FootballSceneKind.STADIUM];
/** Hình được phép cho tin đau buồn: không áo, không cúp, không sân bóng. */
export const GRAVE_KINDS: readonly FootballSceneKind[] = [
  FootballSceneKind.GAVEL,
  FootballSceneKind.MEDICAL,
  FootballSceneKind.CALENDAR,
  FootballSceneKind.NUMBER,
  FootballSceneKind.QUOTE,
  FootballSceneKind.STADIUM,
];

/** Đơn vị là thành tích của một đội: không biết đội nào thì không đưa số lên hình. */
export const TEAM_UNIT_PATTERN = /điểm|bàn|trận|đội|bảng|chức vô địch/u;
/** Ranh giới vế trong một câu. */
export const CLAUSE_PATTERN = /[,;:]\s+/u;
/** Đội đứng ngay sau các từ này là đối tượng so sánh, không phải chủ của con số. */
export const OBJECT_LEAD_PATTERN = /(?<!\p{L})(?:hơn|kém|vượt|sau|bằng|cách|trước|thắng|hạ|thua|gặp|bại)(?: (?:đội|cuối bảng|đội cuối bảng))* ?$/iu;
/** Chữ được phép đứng trước tên đội mà đội vẫn là chủ ngữ của vế. */
export const SUBJECT_LEAD_PATTERN = /^(?:(?:Nhờ vậy|Còn|Và|Trong đó)[, ]*)?$/u;
/** Động từ cho biết hai đội đứng hai bên gặp nhau. */
export const MEETING_PATTERN = /(?<!\p{L})(?:thắng|đánh bại|hạ|hòa|hoà|thua|gặp|tiếp đón|tiếp|đụng độ|chạm trán|đối đầu|so tài|làm khách(?: trước)?)(?!\p{L})/iu;
/** Số ký tự tối đa giữa hai tên đội để còn coi là một cặp được nêu. */
export const MEETING_GAP_CHARS = 40;

/** Cách gọi ngắn chỉ dùng để chọn áo, ngoài bảng tên đội chung. */
export const SCENE_TEAM_ALIASES: Readonly<Record<string, readonly string[]>> = {
  "dong-nai": ["Đồng Nai"],
  cahcm: ["Công an TP HCM", "Công An TP HCM"],
  espanyol: ["Espanyol"],
  "al-hilal": ["Al Hilal", "Al-Hilal"],
};
/** Biệt danh chỉ một đội; chỉ tính khi đội ấy đã được nêu trong cùng đoạn. */
export const TEAM_NICKNAMES: Readonly<Record<string, readonly string[]>> = {
  hagl: ["đội bóng phố núi", "đội phố núi"],
  "the-cong": ["đội bóng áo lính"],
  "nam-dinh": ["đội bóng thành Nam"],
  "ha-tinh": ["đội bóng núi Hồng"],
};
/** Số viết bằng chữ từ một tới mười. */
export const SPELLED_NUMBERS: readonly string[] = ["một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín", "mười"];
/** Số chữ đứng ngay trước đơn vị điểm hoặc bàn; loại số ghép, "điểm này" và "điểm" theo nghĩa khác. */
export const SPELLED_PATTERN =
  /(?<!(?:mươi|mười|trăm|linh|lẻ|cuối|trong|mỗi|sang|đầu) )(?<!\p{L})(một|hai|ba|bốn|năm|sáu|bảy|tám|chín|mười)(?= (?:điểm|bàn)(?!\p{L})(?! (?:này|đó|đáng|nhấn|đến|sáng|tựa|yếu|mạnh|chung|nóng|cộng|nữa|thắng)))/giu;
/** Chỗ cắt vế để mỗi đội có khúc hình riêng. */
export const CLAUSE_BOUNDARY = /(?<=[,;])\s+/u;
/** Chữ được đứng trước tên đội mở một vế mới. */
export const CLAUSE_SUBJECT_LEAD = /^(?:(?:còn|và|nhưng)[, ]*)?$/iu;
/** Câu nói về cả hai bên của trận. */
export const BOTH_SIDES_PATTERN = /(?<!\p{L})(?:hai đội|đôi bên|hai bên|cả hai)(?!\p{L})/iu;
