import type { AiJobId } from "../../ai/jobs";
import { FootballEdition } from "../enums/FootballEdition.enum";
import { FootballRegion } from "../enums/FootballRegion.enum";

/** Cách đọc giờ bóng lăn trong prompt. */
export const VN_KICKOFF_FORMAT: Intl.DateTimeFormatOptions = {
  timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "numeric", day: "numeric", month: "numeric", hour12: false,
};
/** Hạn của cả khâu biên tập, viết và soát một bản tin. */
export const FOOTBALL_SCRIPT_DEADLINE_MS = 25 * 60_000;
/** Chỗ cho kịch bản và phần suy nghĩ của model. */
export const WRITER_MAX_OUTPUT_TOKENS = 32_000;
/** Trần lượt gọi model cho khâu soát mỗi bản, tính cả các lô chia nhỏ và lượt dựng lại mở đầu. */
export const REVIEW_MAX_CALLS = 8;
/** Số câu tối đa một lượt soát; đo 23/12: 100 câu ra 28,5 nghìn token trên trần 32 nghìn. */
export const REVIEW_BATCH_SENTENCES = 80;
/** Số lượt soát chạy song song. */
export const REVIEW_CONCURRENCY = 3;
/** Việc AI của lượt soát: chuỗi mặc định đứng đầu bằng hãng khác với chuỗi của lượt viết. */
export const REVIEW_JOB: AiJobId = "script-critic";
/** Số lượt soát được vá tiếp; sau đó chỉ còn một lượt xác nhận bản vá. */
export const REVIEW_PATCH_ROUNDS = 3;
/** Tin còn câu không chứng minh được vẫn được giữ khi phần đứng trước câu đó đã đạt và dài ít nhất ngần này câu. */
export const MIN_SALVAGED_SENTENCES = 3;
/** Chỗ cho câu trả lời của lượt soát. */
export const REVIEW_MAX_OUTPUT_TOKENS = 32_000;
/** Độ dài bản tin đầy đủ (từ). */
export const SCRIPT_MIN_WORDS = 1300;
/** Trần độ dài bản tin (từ). */
export const SCRIPT_MAX_WORDS = 1700;
/** Ít tin thì sàn co còn ngần này từ mỗi tin. */
export const MIN_WORDS_PER_STORY = 200;
/** Ít tin thì trần co còn ngần này từ mỗi tin. */
export const MAX_WORDS_PER_STORY = 300;
/** Dưới tỉ lệ này của sàn thì không được dựng. */
export const HARD_MIN_RATIO = 0.8;
/** Trên tỉ lệ này của trần thì không được dựng. */
export const HARD_MAX_RATIO = 1.25;
/** Kể dưới tỉ lệ này số tin đã chọn thì không được dựng. */
export const HARD_TOLD_RATIO = 0.75;
/** Còn từ ngần này tin thì không xét tỉ lệ trên; sàn số từ vẫn giữ. */
export const ENOUGH_TOLD_STORIES = 5;
/** Số từ tối đa của đoạn tin toà án. */
export const COURT_MAX_WORDS = 100;
/** Trùng liền ngần này từ với bài báo là chép câu. */
export const COPIED_RUN_WORDS = 12;
/** Chức danh bỏ qua khi so câu chép: ai viết cũng phải dùng đúng chữ đó. */
export const ROLE_WORDS: readonly string[] = [
  "huấn luyện viên", "hlv", "chủ tịch", "đội trưởng", "tiền đạo", "tiền vệ", "hậu vệ", "trung vệ", "thủ môn", "câu lạc bộ", "clb", "đội tuyển", "liên đoàn",
];
/** Cách nói dè dặt cho tiêu đề, tít và mở đầu nhắc tin chưa xác nhận. */
export const HEDGE_WORDS: readonly string[] = [
  "theo", "tin đồn", "đồn", "chưa chính thức", "chưa được xác nhận", "chưa xác nhận", "được cho là", "đưa tin", "cân nhắc", "có thể",
];
/** Lời mở đầu không chứa khẳng định nào, dùng khi mở đầu dựng lại cũng bị bắt lỗi. */
export const NEUTRAL_OPENING = "Chào các bạn, mời đến với bản tin bóng đá.";
/** Lời kết không chứa khẳng định nào. */
export const FALLBACK_CLOSING = "Cảm ơn các bạn đã theo dõi, hẹn gặp lại.";
/** Tên mảng khi phải đặt tít dự phòng. */
export const REGION_NAMES: Readonly<Record<FootballRegion, string>> = {
  [FootballRegion.VIETNAM]: "bóng đá Việt Nam",
  [FootballRegion.ENGLAND]: "bóng đá Anh",
  [FootballRegion.EUROPE]: "bóng đá châu Âu",
  [FootballRegion.OTHER]: "bóng đá quốc tế",
};
/** Tên bản tin theo khung. */
export const EDITION_NAMES: Readonly<Record<FootballEdition, string>> = {
  [FootballEdition.MORNING]: "Bản tin bóng đá sáng",
  [FootballEdition.EVENING]: "Bản tin bóng đá tối",
  [FootballEdition.COMEDY]: "Tập hài bóng đá",
};
/** Giờ phát của từng khung, giờ VN. */
export const SLOT_HOURS: Readonly<Record<FootballEdition, string>> = {
  [FootballEdition.MORNING]: "06:00",
  [FootballEdition.EVENING]: "18:00",
  [FootballEdition.COMEDY]: "18:00",
};
