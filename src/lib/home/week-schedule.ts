import { clockVn } from "@/lib/home-schedule";
import {
  DATE_PART_WIDTH, DAYS_PER_WEEK, ISO_DAY_LENGTH, MONDAY_INDEX, MS_PER_DAY, MS_PER_HOUR, VN_OFFSET_HOURS, WEEKDAY_LABELS, WEEK_OFFSET_MAX, WEEK_OFFSET_MIN,
} from "./constants/home.constant";
import { DayGap } from "./enums/DayGap.enum";
import { EventStatus } from "./enums/EventStatus.enum";

/** Một giờ đăng đầu vào của lịch tuần. */
export interface WeekEventInput {
  /** Giờ hẹn đăng. */
  at: Date;
  /** Khoá kênh. */
  channel: string;
  /** Số chương trong bộ. */
  chapterNo: number;
  /** Tên chương. */
  title: string;
  /** Trạng thái đăng. */
  status: EventStatus;
}

/** Một giờ đăng đã chuẩn bị để hiện. */
export interface WeekEvent extends WeekEventInput {
  /** Giờ:phút theo giờ Việt Nam. */
  timeText: string;
  /** Quá giờ hẹn mà chưa lên YouTube. */
  isLate: boolean;
}

/** Một ngày của lịch tuần. */
export interface WeekDay {
  /** Ngày dạng yyyy-mm-dd theo giờ Việt Nam. */
  dayKey: string;
  /** Nhãn thứ: T2…CN. */
  weekday: string;
  /** Ngày trong tháng. */
  dayOfMonth: number;
  /** Tháng 1–12. */
  month: number;
  /** Năm. */
  year: number;
  /** Là hôm nay. */
  isToday: boolean;
  /** Giờ đăng trong ngày, sớm trước. */
  events: WeekEvent[];
  /** Ngày thiếu video: trống, thiếu kênh hoặc không thiếu. */
  gap: DayGap;
  /** Các kênh chưa có video trong ngày thiếu. */
  missingChannels: string[];
}

/** Đầu vào dựng lịch tuần. */
export interface WeekScheduleInput {
  /** Mọi giờ đăng cần xếp; giờ ngoài tuần bị bỏ. */
  events: WeekEventInput[];
  /** Bây giờ. */
  now: Date;
  /** Số tuần lệch so với tuần này. */
  weekOffset: number;
  /** Các kênh phải có video mỗi ngày. */
  channels: string[];
}

/** Đầu vào để biết một giờ đăng đã lên YouTube hay chưa. */
export interface EventStatusInput {
  /** Video đã có trên YouTube. */
  isOnYoutube: boolean;
  /** Giờ hẹn đăng. */
  at: Date;
}

/** Khoảng thời gian của một tuần lịch. */
export interface WeekBounds {
  /** Thứ Hai 00:00 giờ Việt Nam. */
  start: Date;
  /** Thứ Hai tuần sau, 00:00 giờ Việt Nam. */
  end: Date;
}

/** Độ lệch múi giờ Việt Nam tính bằng mili giây. */
const VN_OFFSET_MS = VN_OFFSET_HOURS * MS_PER_HOUR;

/** Chuỗi số nguyên có dấu tuỳ chọn. */
const INTEGER_PATTERN = /^-?\d+$/;

/**
 * Đọc số tuần lệch từ tham số URL.
 * @param raw - giá trị `?tuan=`
 * @returns số nguyên kẹp trong khoảng cho phép; sai hoặc thiếu thì 0
 */
export function clampWeekOffset(raw: string | undefined): number {
  if (raw === undefined || !INTEGER_PATTERN.test(raw)) {
    return 0;
  }

  const parsed = Number(raw);

  return Math.min(WEEK_OFFSET_MAX, Math.max(WEEK_OFFSET_MIN, parsed));
}

/**
 * Mốc 00:00 giờ Việt Nam của ngày chứa thời điểm, tính theo mili giây UTC.
 * @param date - thời điểm
 * @returns mili giây UTC của 00:00 giờ Việt Nam cùng ngày
 */
function vnDayStartMs(date: Date): number {
  const shifted = date.getTime() + VN_OFFSET_MS;

  return Math.floor(shifted / MS_PER_DAY) * MS_PER_DAY - VN_OFFSET_MS;
}

/**
 * Thứ Hai 00:00 giờ Việt Nam của tuần chứa thời điểm.
 * @param date - thời điểm
 * @returns mili giây UTC của Thứ Hai đầu tuần
 */
function mondayStartMs(date: Date): number {
  const dayStart = vnDayStartMs(date);
  const weekday = new Date(dayStart + VN_OFFSET_MS).getUTCDay();
  const daysSinceMonday = (weekday - MONDAY_INDEX + DAYS_PER_WEEK) % DAYS_PER_WEEK;

  return dayStart - daysSinceMonday * MS_PER_DAY;
}

/**
 * Khoảng thời gian của tuần lịch.
 * @param now - bây giờ
 * @param weekOffset - số tuần lệch so với tuần này
 * @returns đầu và cuối tuần
 */
export function weekBounds(now: Date, weekOffset: number): WeekBounds {
  const startMs = mondayStartMs(now) + weekOffset * DAYS_PER_WEEK * MS_PER_DAY;
  const endMs = startMs + DAYS_PER_WEEK * MS_PER_DAY;

  return { start: new Date(startMs), end: new Date(endMs) };
}

/**
 * Trạng thái giờ đăng theo việc đã có trên YouTube hay chưa.
 * @param source - cờ đã lên YouTube và giờ hẹn
 * @param now - bây giờ
 * @returns Đã đăng, đang hẹn hoặc chưa lên YouTube
 */
export function eventStatusOf(source: EventStatusInput, now: Date): EventStatus {
  if (!source.isOnYoutube) {
    return EventStatus.Pending;
  }

  if (source.at.getTime() <= now.getTime()) {
    return EventStatus.Published;
  }

  return EventStatus.Scheduled;
}

/**
 * Giờ đăng kèm giờ:phút VN và cờ trễ.
 * @param event - giờ đăng đầu vào
 * @param now - bây giờ
 * @returns giờ đăng đã chuẩn bị
 */
function toWeekEvent(event: WeekEventInput, now: Date): WeekEvent {
  const isPastDue = event.at.getTime() < now.getTime();
  const isLate = event.status === EventStatus.Pending && isPastDue;

  return { ...event, timeText: clockVn(event.at), isLate };
}

/**
 * Ngày thiếu video: chỉ xét hôm nay và tương lai.
 * @param events - giờ đăng của ngày
 * @param channels - các kênh phải có video
 * @param isPast - ngày đã qua
 * @returns kiểu thiếu và các kênh thiếu
 */
function gapOf(events: WeekEvent[], channels: string[], isPast: boolean): { gap: DayGap; missingChannels: string[] } {
  if (isPast) {
    return { gap: DayGap.None, missingChannels: [] };
  }

  const presentChannels = events.map((event) => event.channel);
  const present = new Set(presentChannels);
  const missingChannels = channels.filter((channel) => !present.has(channel));
  if (missingChannels.length === 0) {
    return { gap: DayGap.None, missingChannels };
  }

  const gap = events.length === 0 ? DayGap.Empty : DayGap.MissingChannel;

  return { gap, missingChannels };
}

/**
 * Bảy ngày Thứ Hai → Chủ Nhật theo giờ Việt Nam, mỗi ngày kèm giờ đăng và tình trạng thiếu video.
 * @param request - giờ đăng, bây giờ, số tuần lệch và các kênh
 * @returns bảy ngày của tuần
 */
export function weekSchedule(request: WeekScheduleInput): WeekDay[] {
  const { events, now, weekOffset, channels } = request;
  const { start } = weekBounds(now, weekOffset);
  const todayStartMs = vnDayStartMs(now);
  const prepared = events.map((event) => toWeekEvent(event, now));
  const toDay = (_: unknown, index: number): WeekDay => {
    const dayStartMs = start.getTime() + index * MS_PER_DAY;
    const dayEvents = prepared.filter((event) => vnDayStartMs(event.at) === dayStartMs).sort((a, b) => a.at.getTime() - b.at.getTime());
    const shifted = new Date(dayStartMs + VN_OFFSET_MS);
    const { gap, missingChannels } = gapOf(dayEvents, channels, dayStartMs < todayStartMs);

    const dayKey = shifted.toISOString().slice(0, ISO_DAY_LENGTH);
    const weekday = WEEKDAY_LABELS[shifted.getUTCDay()];
    const isToday = dayStartMs === todayStartMs;
    const dateParts = { dayOfMonth: shifted.getUTCDate(), month: shifted.getUTCMonth() + 1, year: shifted.getUTCFullYear() };

    return { dayKey, weekday, ...dateParts, isToday, events: dayEvents, gap, missingChannels };
  };

  return Array.from({ length: DAYS_PER_WEEK }, toDay);
}

/**
 * Số có đủ hai chữ số.
 * @param value - số
 * @returns chữ số đệm 0
 */
function pad2(value: number): string {
  return String(value).padStart(DATE_PART_WIDTH, "0");
}

/**
 * Nhãn khoảng tuần: "Tuần 21 – 27/12/2026" hoặc "Tuần 28/12 – 03/01/2027" khi qua tháng.
 * @param days - bảy ngày của tuần
 * @returns nhãn
 */
export function weekRangeLabel(days: WeekDay[]): string {
  const first = days[0];
  const last = days[days.length - 1];
  const lastText = `${pad2(last.dayOfMonth)}/${pad2(last.month)}/${last.year}`;
  const isSameMonth = first.month === last.month;
  const firstText = isSameMonth ? pad2(first.dayOfMonth) : `${pad2(first.dayOfMonth)}/${pad2(first.month)}`;

  return `Tuần ${firstText} – ${lastText}`;
}

/** Một mục của danh sách agenda: một ngày, hoặc dòng gom các ngày trống. */
export type AgendaItem = { kind: "day"; day: WeekDay } | { kind: "empty-run"; days: WeekDay[] };

/**
 * Gom mọi ngày hoàn toàn trống (không giờ đăng, không phải hôm nay) thành một dòng ở cuối, giữ nguyên các ngày còn lại.
 * @param days - bảy ngày của tuần
 * @returns các mục agenda
 */
export function groupAgenda(days: WeekDay[]): AgendaItem[] {
  const isEmptyDay = (day: WeekDay) => day.gap === DayGap.Empty && day.events.length === 0 && !day.isToday;
  const items: AgendaItem[] = days.filter((day) => !isEmptyDay(day)).map((day): AgendaItem => ({ kind: "day", day }));
  const emptyDays = days.filter(isEmptyDay);
  if (emptyDays.length === 0) {
    return items;
  }

  return [...items, { kind: "empty-run", days: emptyDays }];
}
