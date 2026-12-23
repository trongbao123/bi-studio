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
