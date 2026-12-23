import { FootballEdition } from "../enums/FootballEdition.enum";
import { ScriptSegmentKind } from "../enums/ScriptSegmentKind.enum";

/** Trần ký tự tiêu đề YouTube. */
export const YOUTUBE_TITLE_MAX_CHARS = 100;

/** Trần byte mô tả YouTube. */
export const YOUTUBE_DESCRIPTION_MAX_BYTES = 5000;

/** Trần ký tự của cả bộ tag (tag có dấu cách tính thêm hai dấu ngoặc kép). */
export const YOUTUBE_TAGS_MAX_CHARS = 500;

/** YouTube chỉ chia chương khi có ít nhất ngần này mốc. */
export const CHAPTER_MIN_COUNT = 3;

/** Hai mốc chương phải cách nhau ít nhất ngần này giây. */
export const CHAPTER_MIN_GAP_SECONDS = 10;

/** Dòng đầu mô tả theo khung. */
export const EDITION_DESCRIPTION_NAMES: Readonly<Record<FootballEdition, string>> = {
  [FootballEdition.MORNING]: "Bản tin bóng đá sáng",
  [FootballEdition.EVENING]: "Bản tin bóng đá tối",
  [FootballEdition.COMEDY]: "Tập hài bóng đá",
};

/** Tên mốc chương của đoạn không thuộc một tin. */
export const CHAPTER_LABELS: Readonly<Partial<Record<ScriptSegmentKind, string>>> = {
  [ScriptSegmentKind.OPENING]: "Mở đầu",
  [ScriptSegmentKind.RESULTS]: "Kết quả trận đấu",
  [ScriptSegmentKind.FIXTURES]: "Lịch Ngoại hạng Anh",
  [ScriptSegmentKind.CLOSING]: "Lời kết",
};

/** Nhãn của tin chuyển nhượng còn là đồn. */
export const RUMOUR_LABEL = "(tin đồn)";

/** Nhãn của tin chưa được xác nhận. */
export const UNCONFIRMED_LABEL = "(chưa xác nhận)";

/** Đề mục danh sách tin. */
export const STORIES_HEADING = "Trong bản tin này:";

/** Đề mục mốc thời gian. */
export const CHAPTERS_HEADING = "Mốc thời gian:";

/** Đề mục nguồn báo. */
export const SOURCES_HEADING = "Nguồn:";

/** Số link nguồn tối đa của một tin. */
export const MAX_LINKS_PER_STORY = 2;

/** Mở đầu dòng ghi công các báo dùng để xác nhận tỉ số giải khác. */
export const CONFIRMED_SOURCE_PREFIX = "Tỉ số giải khác theo:";

/** Dòng nguồn tỉ số và lịch. */
export const FIXTURES_SOURCE_LINE = "Tỉ số và lịch Ngoại hạng Anh: https://fantasy.premierleague.com";

/** Tag của mọi bản tin. */
export const FOOTBALL_BASE_TAGS: readonly string[] = ["bóng đá", "tin bóng đá", "bản tin bóng đá", "bóng đá hôm nay", "bóng đá cà khịa"];

/** Tag thêm khi bản tin có chuyện chuyển nhượng. */
export const TRANSFER_TAG = "chuyển nhượng";

/** Dòng khai nội dung có AI ở cuối mô tả; hình của bản tin do code vẽ nên chỉ nêu biên tập và giọng đọc. */
export const FOOTBALL_AI_NOTE = "(Nội dung có sử dụng AI hỗ trợ biên tập và giọng đọc.)";
