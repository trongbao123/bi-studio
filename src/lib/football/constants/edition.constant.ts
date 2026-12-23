import { MS_PER_DAY, MS_PER_HOUR } from "../../video-highlights";
import { FootballEdition } from "../enums/FootballEdition.enum";
import { FootballEditionStatus } from "../enums/FootballEditionStatus.enum";

const MS_PER_MINUTE = 60_000;

/** Khoá app_settings của một khung: `football_edition:<seriesId>:<ngày VN>:<khung>`. */
export const EDITION_KEY_PREFIX = "football_edition:";

/** Đuôi khoá đánh dấu tin báo của một khung. */
export const EDITION_NOTICE_SUFFIX = ":notice";

/** Khoá giữ mốc bộ bắt đầu tự chạy: `football_since:<seriesId>`. */
export const EDITION_SINCE_PREFIX = "football_since:";

/** Nhịp tim của job đang giữ khung. */
export const EDITION_HEARTBEAT_MS = 2 * MS_PER_MINUTE;

/**
 * Lease của một lượt giữ: im quá ngần này thì job coi như đã chết. Nhịp tim gia hạn lease suốt lúc job chạy, nên lease
 * ngắn hơn thời gian dựng vẫn an toàn và job chết được lấy lại trước hạn.
 */
export const EDITION_LEASE_MS = 10 * MS_PER_MINUTE;

/** Số lượt tối đa của mỗi bước: viết và dựng đếm riêng. */
export const EDITION_MAX_ATTEMPTS = 3;

/** TẠM, chờ lát 5 đo: thời gian chừa cho bước viết. */
export const EDITION_WRITE_MS = 30 * MS_PER_MINUTE;

/** TẠM, chờ lát 5 đo: thời gian chừa cho bước dựng (mục tiêu trong brief). */
export const EDITION_RENDER_MS = 90 * MS_PER_MINUTE;

/** Tập hài xác định được lịch nhưng chưa chạy; lát 7 mới bật. */
export const FOOTBALL_COMEDY_ENABLED = false;

/** Thứ Ba và thứ Sáu theo `getUTCDay` của ngày VN. */
export const COMEDY_WEEKDAYS: readonly number[] = [2, 5];

/**
 * Tuổi thọ tính từ mốc mở khung (mốc mở lấy ở cửa sổ tin). `buildMs` là hạn dựng xong. `publishMs` là hạn còn được
 * duyệt và đăng: GIẢ ĐỊNH của agent, chủ kênh chưa chốt (sáng tới 16:00, tối tới 10:00 hôm sau, hài 96 giờ).
 */
export const EDITION_DEADLINES: Readonly<Record<FootballEdition, { buildMs: number; publishMs: number }>> = {
  [FootballEdition.MORNING]: { buildMs: 6 * MS_PER_HOUR, publishMs: 10 * MS_PER_HOUR },
  [FootballEdition.EVENING]: { buildMs: 6 * MS_PER_HOUR, publishMs: 16 * MS_PER_HOUR },
  [FootballEdition.COMEDY]: { buildMs: 72 * MS_PER_HOUR, publishMs: 96 * MS_PER_HOUR },
};

/** Trạng thái kết thúc: không giữ lại. */
export const EDITION_CLOSED_STATUSES: readonly FootballEditionStatus[] = [
  FootballEditionStatus.DONE,
  FootballEditionStatus.SKIPPED,
  FootballEditionStatus.EXPIRED,
];

/** Trạng thái không còn nhận lệnh ghi của job. */
export const EDITION_STOPPED_STATUSES: readonly FootballEditionStatus[] = [...EDITION_CLOSED_STATUSES, FootballEditionStatus.FAILED];

/** Chỉ khung trong ngần này được đọc cho lịch sử tin, tin báo và kiểm bản ghi. */
export const EDITION_HISTORY_LOOKBACK_MS = 7 * MS_PER_DAY;

/** Khoá cũ hơn ngần này được dọn. */
export const EDITION_RETENTION_MS = 30 * MS_PER_DAY;

/** Tin đang gửi quá ngần này coi như tiến trình đã chết và được gửi lại. */
export const EDITION_NOTICE_SEND_LEASE_MS = 5 * MS_PER_MINUTE;

/** Không có nhịp nào lâu hơn ngần này thì báo gộp một tin thay vì liệt kê từng khung lỡ. */
export const EDITION_SILENCE_MS = MS_PER_DAY;

/** Đuôi khoá của tin báo gộp: `football_edition:<seriesId>:<ngày VN>:outage`. */
export const EDITION_OUTAGE_SUFFIX = ":outage";

/** Một truy vấn nhịp tim luôn được chờ ít nhất ngần này trước khi coi là treo, kể cả khi lease đã gần hoặc quá hạn. */
export const EDITION_BEAT_GRACE_MS = 30_000;

/** Lý do ghi lên video chờ dựng của khung đã quá hạn. */
export const EDITION_EXPIRED_VIDEO_REASON = "Khung bóng đá quá hạn dựng, không dựng nữa.";

/** Phiên bản của bản tin lưu cùng chương. */
export const BULLETIN_VERSION = 1;

/** Lý do ghi cho khung mà lượt cuối chết không kịp báo lỗi. */
export const EDITION_STALLED_REASON = "job dừng giữa chừng, không còn nhịp tim";

/** Tên khung dùng trong tin báo. */
export const EDITION_NOTICE_NAMES: Readonly<Record<FootballEdition, string>> = {
  [FootballEdition.MORNING]: "bản tin sáng",
  [FootballEdition.EVENING]: "bản tin tối",
  [FootballEdition.COMEDY]: "tập hài",
};
