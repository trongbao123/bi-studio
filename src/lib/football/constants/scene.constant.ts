import { FootballEdition } from "../enums/FootballEdition.enum";

/** Bề ngang khung hình. */
export const FRAME_WIDTH = 1920;
/** Chiều cao khung hình. */
export const FRAME_HEIGHT = 1080;
/** Khung hình mỗi giây. */
export const FRAME_RATE = 25;
/** Đáy vùng vẽ nội dung; phần dưới dành cho phụ đề. */
export const SAFE_BOTTOM = 850;

/** Cảnh dài nhất (giây). */
export const SCENE_MAX_SECONDS = 8;
/** Độ dài nhắm tới khi phải chia một đoạn lời đọc. */
export const SCENE_TARGET_SECONDS = 7;
/** Cảnh đã dài tới mức này thì câu kế mở cảnh mới. */
export const SCENE_MIN_SECONDS = 2.5;
/** Cảnh hay câu có dữ kiện chỉ được đứng riêng khi dài từ mức này. */
export const DATA_MIN_SECONDS = 1.2;
/** Cảnh cuối đoạn ngắn hơn mức này thì gộp vào cảnh trước. */
export const SCENE_TAIL_SECONDS = 1.9;
/** Được dời điểm cắt về cuối câu phụ đề trong khoảng này. */
export const SCENE_SNAP_SECONDS = 0.5;

/** Chữ tối đa của một ý chính trên hình. */
export const POINT_MAX_CHARS = 110;
/** Số tít tin nhắc lại ở đoạn mở đầu. */
export const OPENING_HEADLINES = 3;
/** Số trận tối đa trên một thẻ. */
export const MATCHES_PER_CARD = 5;
/** Số hàng bảng xếp hạng trên một thẻ. */
export const TABLE_ROWS_PER_CARD = 10;
/** Số thẻ bảng liền nhau trước khi chen một cảnh hình. */
export const BOARDS_BEFORE_POINT = 2;
/** Độ dài cảnh chuyển mảng (giây). */
export const CHAPTER_SECONDS = 1.6;
/** Đoạn ngắn hơn mức này thì không chen cảnh chuyển mảng. */
export const CHAPTER_MIN_SEGMENT_SECONDS = 5;

/** Số đội Ngoại hạng Anh. */
export const LEAGUE_TEAMS = 20;
/** Số trận cả mùa của một đội. */
export const SEASON_MATCHES = 38;
/** Trận hoãn chưa có giờ mà mỗi đội được thiếu trong dữ liệu. */
export const MAX_UNSCHEDULED_MATCHES = 2;
/** Điểm một trận thắng. */
export const WIN_POINTS = 3;

/** Loại đoạn lời đọc; khớp giá trị `ScriptSegmentKind` của bước viết. */
export const SEGMENT_KINDS = {
  title: "tieu-de",
  opening: "mo-dau",
  story: "tin",
  results: "ket-qua",
  fixtures: "lich-dau",
  closing: "ket",
} as const;

/** Phân loại chuyển nhượng; khớp giá trị `TransferState` của bước biên tập. */
export const TRANSFER_STATES = { done: "da-xong", rumour: "tin-don", unclear: "chua-ro" } as const;

/** Tên bản tin theo khung. */
export const BULLETIN_NAMES: Readonly<Record<FootballEdition, string>> = {
  [FootballEdition.MORNING]: "BẢN TIN SÁNG",
  [FootballEdition.EVENING]: "BẢN TIN TỐI",
  [FootballEdition.COMEDY]: "BẢN TIN BÓNG ĐÁ",
};

/** Tên thứ trong tuần, bắt đầu từ Chủ nhật. */
export const WEEKDAY_NAMES = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"] as const;

/** Nhãn và tiêu đề cố định trên hình. */
export const SCENE_LABELS = {
  headline: "TÍT TIN",
  transfer: "CHUYỂN NHƯỢNG",
  rumour: "TIN ĐỒN",
  unclear: "CHƯA XÁC NHẬN",
  news: "BẢN TIN",
  results: "KẾT QUẢ",
  fixtures: "LỊCH ĐẤU",
  table: "BẢNG XẾP HẠNG",
  league: "Ngoại hạng Anh",
  resultsHeading: "Kết quả Ngoại hạng Anh",
  fixturesHeading: "Lịch đấu Ngoại hạng Anh",
  tableSource: "Tính từ kết quả FPL",
  outro: "HẸN GẶP LẠI",
  accordingTo: "Theo",
  sources: "Nguồn:",
} as const;
