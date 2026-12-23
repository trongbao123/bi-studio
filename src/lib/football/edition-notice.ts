import { escapeHtml } from "../notify";
import { MS_PER_DAY } from "../video-highlights";
import { COMEDY_WEEKDAYS, EDITION_HISTORY_LOOKBACK_MS, EDITION_NOTICE_NAMES } from "./constants/edition.constant";
import { footballSlot, vietnamDate, type FootballSlot } from "./edition";
import { isFootballEditionExhausted, type FootballEditionRecord } from "./edition-record";
import { FootballEdition } from "./enums/FootballEdition.enum";
import { FootballEditionStatus } from "./enums/FootballEditionStatus.enum";

/** Một tin cần báo, khoá theo khung để chỉ gửi một lần. */
export interface FootballNotice {
  key: string;
  text: string;
}

function editionsOn({ date, comedy }: { date: string; comedy: boolean }): FootballSlot[] {
  const news = [FootballEdition.MORNING, FootballEdition.EVENING];
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  const hasComedy = comedy && COMEDY_WEEKDAYS.includes(weekday);
  const editions = hasComedy ? [...news, FootballEdition.COMEDY] : news;

  return editions.map((edition) => footballSlot({ date, edition }));
}

function dateDaysAgo({ nowMs, days }: { nowMs: number; days: number }): string {
  const instant = nowMs - days * MS_PER_DAY;

  return vietnamDate(instant);
}

/**
 * Các khung đã mở mà hạn dựng còn trong cửa sổ đọc.
 * @param query - giờ DB và cờ tập hài
 * @returns khung cần xét tin báo
 */
export function footballNoticeSlots({ nowMs, comedy }: { nowMs: number; comedy: boolean }): FootballSlot[] {
  const earliestMs = nowMs - EDITION_HISTORY_LOOKBACK_MS;
  const span = { length: EDITION_HISTORY_LOOKBACK_MS / MS_PER_DAY + 1 };
  const dates = Array.from(span, (_, days) => dateDaysAgo({ nowMs, days }));
  const slots = dates.flatMap((date) => editionsOn({ date, comedy }));
  const isListed = ({ startsAt, buildBy }: FootballSlot) => startsAt.getTime() <= nowMs && buildBy.getTime() > earliestMs;

  return slots.filter(isListed);
}

interface SlotNoticeQuery {
  key: string;
  slot: FootballSlot;
  record: FootballEditionRecord | null;
  nowMs: number;
  sinceMs: number | null;
}

function slotName({ edition, date }: FootballSlot): string {
  const name = `${EDITION_NOTICE_NAMES[edition]} ${date}`;

  return name;
}

function missedText({ slot, nowMs, sinceMs }: SlotNoticeQuery): string | null {
  const enabledInTime = sinceMs !== null && slot.startsAt.getTime() >= sinceMs;
  const over = nowMs >= slot.buildBy.getTime();
  if (!enabledInTime || !over) {
    return null;
  }

  const name = slotName(slot);
  const text = `⌛ Lỡ ${name}: không có nhịp nào chạy kịp giờ`;

  return text;
}

function headline(record: FootballEditionRecord): string | null {
  if (record.status === FootballEditionStatus.SKIPPED) {
    return "⚽ Bỏ";
  }

  if (record.status === FootballEditionStatus.EXPIRED) {
    return "⌛ Hết hạn";
  }

  const exhausted = isFootballEditionExhausted(record);

  return exhausted ? "⚠ Đã hết lượt thử cho" : null;
}

function recordText({ slot, record }: { slot: FootballSlot; record: FootballEditionRecord }): string | null {
  const opening = headline(record);
  if (opening === null) {
    return null;
  }

  const name = slotName(slot);
  const reason = escapeHtml(record.reason ?? "chưa dựng xong");
  const text = `${opening} ${name}: ${reason}`;

  return text;
}

/**
 * Câu báo cho một khung: bỏ, hết hạn, hết lượt, hoặc lỡ hẳn sau khi bộ đã bật tự chạy.
 * @param query - khung, bản ghi (null nếu chưa từng có), giờ DB và mốc bật tự chạy
 * @returns null khi không có gì cần báo
 */
export function footballSlotNotice(query: SlotNoticeQuery): string | null {
  const { slot, record } = query;
  if (record) {
    return recordText({ slot, record });
  }

  return missedText(query);
}

/** Khoảng thời gian không có nhịp nào. */
export interface FootballOutage {
  fromMs: number;
  toMs: number;
}

/** Một câu báo gộp cho cả khoảng nghỉ nhịp. */
export function footballOutageNotice({ fromMs, toMs }: FootballOutage): string {
  const from = vietnamDate(fromMs);
  const to = vietnamDate(toMs);
  const text = `⌛ Bóng đá không có nhịp nào chạy kịp giờ từ ${from} đến ${to}: các khung trong khoảng này bị lỡ`;

  return text;
}

/** Câu báo cho bản ghi khung không đọc được. */
export function footballCorruptNotice(key: string): string {
  const escapedKey = escapeHtml(key);
  const text = `⚠ Bản ghi khung hỏng, khung này không được làm: ${escapedKey}`;

  return text;
}
