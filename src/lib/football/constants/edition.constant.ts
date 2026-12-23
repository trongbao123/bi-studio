import { MS_PER_HOUR } from "../../video-highlights";
import { FootballEdition } from "../enums/FootballEdition.enum";
import { FootballEditionStatus } from "../enums/FootballEditionStatus.enum";

const MS_PER_MINUTE = 60_000;

/** Khoá app_settings của một khung: `football_edition:<seriesId>:<ngày VN>:<khung>`. */
export const EDITION_KEY_PREFIX = "football_edition:";

/** Nhịp tim của job đang giữ khung. */
export const EDITION_HEARTBEAT_MS = 2 * MS_PER_MINUTE;

/**
 * Lease của một lượt giữ: im quá ngần này thì job coi như đã chết. Bằng 5 nhịp tim nên rớt vài nhịp chưa mất chỗ,
 * và job chết lúc nào cũng được lấy lại sau tối đa 10 phút, trong khi khung sống 4 giờ.
 */
export const EDITION_LEASE_MS = 10 * MS_PER_MINUTE;

/** Số lần thử tối đa của một khung. */
export const EDITION_MAX_ATTEMPTS = 3;

/** TẠM, chờ lát 5 đo thời gian dựng thật: còn ít hơn ngần này tới hạn thì không bắt đầu (mục tiêu dựng trong brief). */
export const EDITION_MIN_LEAD_MS = 90 * MS_PER_MINUTE;

/** Tập hài xác định được lịch nhưng chưa chạy; lát 7 mới bật. */
export const FOOTBALL_COMEDY_ENABLED = false;

/** Thứ Ba và thứ Sáu theo `getUTCDay` của ngày VN. */
export const COMEDY_WEEKDAYS: readonly number[] = [2, 5];

/** Mốc giờ VN và tuổi thọ của từng khung. */
export const EDITION_SCHEDULE: Readonly<Record<FootballEdition, { clock: string; lifetimeMs: number }>> = {
  [FootballEdition.MORNING]: { clock: "08:00", lifetimeMs: 4 * MS_PER_HOUR },
  [FootballEdition.EVENING]: { clock: "20:00", lifetimeMs: 4 * MS_PER_HOUR },
  [FootballEdition.COMEDY]: { clock: "20:00", lifetimeMs: 72 * MS_PER_HOUR },
};

/** Trạng thái kết thúc: không giữ lại, không ghi thêm. */
export const EDITION_CLOSED_STATUSES: readonly FootballEditionStatus[] = [
  FootballEditionStatus.DONE,
  FootballEditionStatus.SKIPPED,
  FootballEditionStatus.EXPIRED,
];

/** Các khung cũ hơn ngần này không còn ảnh hưởng tới lịch sử tin của khung sau. */
export const EDITION_HISTORY_LOOKBACK_MS = 7 * 24 * MS_PER_HOUR;

/** Tin báo gửi hỏng chỉ được gửi lại trong ngần này sau hạn khung. */
export const EDITION_NOTICE_RETRY_MS = 24 * MS_PER_HOUR;

/** Lý do ghi cho khung mà cả ba job đều chết không kịp báo lỗi. */
export const EDITION_STALLED_REASON = "job dừng giữa chừng, không còn nhịp tim";

/** Tên khung dùng trong tin báo. */
export const EDITION_NOTICE_NAMES: Readonly<Record<FootballEdition, string>> = {
  [FootballEdition.MORNING]: "bản tin sáng",
  [FootballEdition.EVENING]: "bản tin tối",
  [FootballEdition.COMEDY]: "tập hài",
};
