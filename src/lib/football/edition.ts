import { VN_OFFSET_HOURS } from "../home/constants/home.constant";
import { MS_PER_DAY, MS_PER_HOUR } from "../video-highlights";
import { COMEDY_WEEKDAYS, EDITION_MIN_LEAD_MS, EDITION_SCHEDULE, FOOTBALL_COMEDY_ENABLED } from "./constants/edition.constant";
import { FootballEdition } from "./enums/FootballEdition.enum";
import { FootballSlotReason } from "./enums/FootballSlotReason.enum";

const DATE_LENGTH = "YYYY-MM-DD".length;

/** Một khung phát của một ngày giờ VN. */
export interface FootballSlot {
  date: string;
  edition: FootballEdition;
  startsAt: Date;
  expiresAt: Date;
}

/**
 * Mốc bắt đầu và hạn của một khung.
 * @param slot - ngày giờ VN dạng `YYYY-MM-DD` và loại khung
 * @returns khung kèm mốc thời gian tuyệt đối
 * @throws Error khi ngày sai dạng
 */
export function footballSlot({ date, edition }: Pick<FootballSlot, "date" | "edition">): FootballSlot {
  const { clock, lifetimeMs } = EDITION_SCHEDULE[edition];
  const startsAt = new Date(`${date}T${clock}:00+07:00`);
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(startsAt.getTime());
  if (!valid) {
    throw new Error(`Ngày phải dạng YYYY-MM-DD: ${date}`);
  }

  const expiresAt = new Date(startsAt.getTime() + lifetimeMs);

  return { date, edition, startsAt, expiresAt };
}

/** Thời điểm muộn nhất còn được bắt đầu làm một khung. */
export function latestFootballStart({ expiresAt }: FootballSlot): Date {
  const latest = expiresAt.getTime() - EDITION_MIN_LEAD_MS;

  return new Date(latest);
}

function vietnamDate(instant: number): string {
  const vietnamInstant = instant + VN_OFFSET_HOURS * MS_PER_HOUR;
  const shifted = new Date(vietnamInstant);
  const iso = shifted.toISOString();

  return iso.slice(0, DATE_LENGTH);
}

const isStartable = ({ slot, now }: { slot: FootballSlot; now: Date }) => now >= slot.startsAt && now <= latestFootballStart(slot);

function dateDaysBefore({ now, days }: { now: Date; days: number }): string {
  const instant = now.getTime() - days * MS_PER_DAY;

  return vietnamDate(instant);
}

function isComedyDate(date: string): boolean {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();

  return COMEDY_WEEKDAYS.includes(weekday);
}

function comedySlots(now: Date): FootballSlot[] {
  const lifetimeDays = EDITION_SCHEDULE[FootballEdition.COMEDY].lifetimeMs / MS_PER_DAY;
  const span = { length: lifetimeDays + 1 };
  const dates = Array.from(span, (_, days) => dateDaysBefore({ now, days }));
  const comedyDates = dates.filter(isComedyDate);

  return comedyDates.map((date) => footballSlot({ date, edition: FootballEdition.COMEDY }));
}

function missedReason({ slots, now }: { slots: FootballSlot[]; now: Date }): FootballSlotReason {
  const latest = slots.findLast((slot) => now >= slot.startsAt);
  if (!latest) {
    return FootballSlotReason.BEFORE_SLOT;
  }

  return now < latest.expiresAt ? FootballSlotReason.TOO_LATE : FootballSlotReason.SLOT_EXPIRED;
}

/** Thời điểm cần xét; `comedy` chỉ dùng để mở tập hài khi hằng còn tắt. */
export interface FootballEditionQuery {
  now: Date;
  comedy?: boolean;
}

/**
 * Các khung được bắt đầu lúc `now` theo giờ VN, bản tin đứng trước tập hài.
 * @param query - thời điểm (lấy từ đồng hồ DB khi giữ chỗ) và cờ tập hài
 * @returns danh sách khung; rỗng thì `reason` nói vì sao
 */
export function footballEditionAt({ now, comedy = FOOTBALL_COMEDY_ENABLED }: FootballEditionQuery) {
  const date = vietnamDate(now.getTime());
  const news = [FootballEdition.MORNING, FootballEdition.EVENING].map((edition) => footballSlot({ date, edition }));
  const candidates = comedy ? [...news, ...comedySlots(now)] : news;
  const slots = candidates.filter((slot) => isStartable({ slot, now }));
  const reason = slots.length > 0 ? null : missedReason({ slots: news, now });

  return { slots, reason };
}
