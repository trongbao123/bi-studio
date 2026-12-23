import { VN_OFFSET_HOURS } from "../home/constants/home.constant";
import { MS_PER_DAY, MS_PER_HOUR } from "../video-highlights";
import { COMEDY_WEEKDAYS, EDITION_DEADLINES, EDITION_RENDER_MS, EDITION_WRITE_MS, FOOTBALL_COMEDY_ENABLED } from "./constants/edition.constant";
import { FootballEdition } from "./enums/FootballEdition.enum";
import { FootballSlotReason } from "./enums/FootballSlotReason.enum";
import { footballNewsWindow } from "./stories";

const DATE_LENGTH = "YYYY-MM-DD".length;

/** Một khung phát của một ngày giờ VN: mốc mở, hạn dựng và hạn đăng. */
export interface FootballSlot {
  date: string;
  edition: FootballEdition;
  startsAt: Date;
  buildBy: Date;
  publishBy: Date;
}

/**
 * Các mốc của một khung; mốc mở là mốc cuối của cửa sổ tin.
 * @param slot - ngày giờ VN dạng `YYYY-MM-DD` và loại khung
 * @returns khung kèm mốc thời gian tuyệt đối
 * @throws Error khi ngày sai dạng
 */
export function footballSlot({ date, edition }: Pick<FootballSlot, "date" | "edition">): FootballSlot {
  const { end: startsAt } = footballNewsWindow({ date, edition });
  const { buildMs, publishMs } = EDITION_DEADLINES[edition];
  const opensAtMs = startsAt.getTime();
  const buildBy = new Date(opensAtMs + buildMs);
  const publishBy = new Date(opensAtMs + publishMs);

  return { date, edition, startsAt, buildBy, publishBy };
}

/**
 * Thời điểm muộn nhất còn được bắt đầu làm một khung.
 * @param query - khung và đã có kịch bản hay chưa
 * @returns đã có kịch bản thì chỉ chừa giờ dựng, chưa có thì chừa cả giờ viết
 */
export function latestFootballStart({ slot, scripted }: { slot: FootballSlot; scripted: boolean }): Date {
  const reserveMs = scripted ? EDITION_RENDER_MS : EDITION_WRITE_MS + EDITION_RENDER_MS;
  const latest = slot.buildBy.getTime() - reserveMs;

  return new Date(latest);
}

/** Ngày giờ VN dạng `YYYY-MM-DD` của một thời điểm. */
export function vietnamDate(instant: number): string {
  const vietnamInstant = instant + VN_OFFSET_HOURS * MS_PER_HOUR;
  const shifted = new Date(vietnamInstant);
  const iso = shifted.toISOString();

  return iso.slice(0, DATE_LENGTH);
}

function dateDaysBefore({ nowMs, days }: { nowMs: number; days: number }): string {
  const instant = nowMs - days * MS_PER_DAY;

  return vietnamDate(instant);
}

function isComedyDate(date: string): boolean {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();

  return COMEDY_WEEKDAYS.includes(weekday);
}

function comedySlots(nowMs: number): FootballSlot[] {
  const lifetimeDays = EDITION_DEADLINES[FootballEdition.COMEDY].buildMs / MS_PER_DAY;
  const span = { length: lifetimeDays + 1 };
  const dates = Array.from(span, (_, days) => dateDaysBefore({ nowMs, days }));
  const comedyDates = dates.filter(isComedyDate);

  return comedyDates.map((date) => footballSlot({ date, edition: FootballEdition.COMEDY }));
}

function isStartable({ slot, now, scripted }: { slot: FootballSlot; now: Date; scripted: boolean }): boolean {
  const latest = latestFootballStart({ slot, scripted });

  return now >= slot.startsAt && now <= latest;
}

function missedReason({ slots, now }: { slots: FootballSlot[]; now: Date }): FootballSlotReason {
  const latest = slots.findLast((slot) => now >= slot.startsAt);
  if (!latest) {
    return FootballSlotReason.BEFORE_SLOT;
  }

  return now < latest.buildBy ? FootballSlotReason.TOO_LATE : FootballSlotReason.SLOT_EXPIRED;
}

/** Thời điểm cần xét; `comedy` chỉ dùng để mở tập hài khi hằng còn tắt. */
export interface FootballEditionQuery {
  now: Date;
  comedy?: boolean;
}

/**
 * Các khung mở lúc `now` theo giờ VN, bản tin đứng trước tập hài.
 * @param query - thời điểm (lấy từ đồng hồ DB khi giữ chỗ) và cờ tập hài
 * @returns `slots` bắt đầu mới được; `resumable` còn làm tiếp được nếu đã có kịch bản; `reason` khi `slots` rỗng
 */
export function footballEditionAt({ now, comedy = FOOTBALL_COMEDY_ENABLED }: FootballEditionQuery) {
  const nowMs = now.getTime();
  const date = vietnamDate(nowMs);
  const news = [FootballEdition.MORNING, FootballEdition.EVENING].map((edition) => footballSlot({ date, edition }));
  const candidates = comedy ? [...news, ...comedySlots(nowMs)] : news;
  const slots = candidates.filter((slot) => isStartable({ slot, now, scripted: false }));
  const resumable = candidates.filter((slot) => isStartable({ slot, now, scripted: true }));
  const reason = slots.length > 0 ? null : missedReason({ slots: news, now });

  return { slots, resumable, reason };
}
