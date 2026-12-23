/** Lịch đăng 7 ngày của trang Video, theo giờ Việt Nam. Thuần. */
import { clockVn, type ScheduleDay, scheduleStrip, vnDayIndex } from "@/lib/home-schedule";
import { RenderStatus } from "./[id]/timeline/enums/RenderStatus.enum";
import { CALENDAR_DAYS } from "./constants/video-hub.constant";
import { HubGroup } from "./enums/HubGroup.enum";
import { HubTone } from "./enums/HubTone.enum";
import type { HubItem } from "./hub-model";
import { chapterLabel, dayMonth } from "./hub-row";

/** Tên thứ trên ô lịch. */
const WEEKDAY_NAMES = { CN: "CN", T2: "Thứ 2", T3: "Thứ 3", T4: "Thứ 4", T5: "Thứ 5", T6: "Thứ 6", T7: "Thứ 7" };

/** Phần trăm của tiến độ 0–1. */
const PERCENT = 100;

/** Một video hẹn đăng. */
export interface HubSlot {
  /** Video. */
  id: number;
  /** "19:00". */
  time: string;
  /** "31/12". */
  date: string;
  /** "Ch.40". */
  chapter: string;
  /** Trạng thái bằng lời. */
  state: string;
  /** Màu trạng thái. */
  tone: HubTone;
}

/** Một ô ngày. */
export interface HubDay {
  /** yyyy-mm-dd. */
  key: string;
  /** "Hôm nay 23/12". */
  label: string;
  /** Là hôm nay. */
  isToday: boolean;
  /** Video sớm nhất trong ngày. */
  slot: HubSlot | null;
  /** Số video còn lại trong ngày. */
  more: number;
}

/** Lịch đăng. */
export interface HubCalendar {
  /** 7 ngày kể từ hôm nay. */
  days: HubDay[];
  /** Video hẹn sau 7 ngày. */
  later: HubSlot[];
}

/**
 * @param item - video có giờ hẹn
 * @returns trạng thái ghi trên lịch
 */
function slotState({ video, group, wait }: HubItem): { state: string; tone: HubTone } {
  if (wait) {
    return { state: "Chờ trình duyệt", tone: HubTone.Accent };
  }

  if (group === HubGroup.Waiting) {
    const state = video.hasExport ? "Chờ bạn xem" : "Bị giữ";

    return { state, tone: HubTone.Accent };
  }

  if (group === HubGroup.Running) {
    const percent = Math.round((video.pct ?? 0) * PERCENT);
    const state = video.status === RenderStatus.Rendering ? `Đang dựng ${percent}%` : "Chờ dựng";

    return { state, tone: HubTone.Run };
  }

  if (group === HubGroup.Failed) {
    return { state: "Lỗi dựng", tone: HubTone.Bad };
  }

  return group === HubGroup.Ready ? { state: "Chờ đăng", tone: HubTone.Plain } : { state: "Đã lên lịch", tone: HubTone.Ok };
}

/**
 * @param item - video có giờ hẹn
 * @returns ô hẹn đăng
 */
function toSlot(placed: HubItem): HubSlot {
  const at = new Date(placed.video.publishAt!);

  const time = clockVn(at);
  const date = dayMonth(at);
  const chapter = chapterLabel(placed.video);
  const status = slotState(placed);

  return { id: placed.video.id, time, date, chapter, ...status };
}

/**
 * @param day - ngày trên dải lịch
 * @param inDay - video hẹn trong ngày, sớm trước
 * @returns ô ngày
 */
function dayCell(day: ScheduleDay, inDay: HubItem[]): HubDay {
  const [first] = inDay;
  const month = Number(day.dayKey.split("-")[1]);
  const name = day.isToday ? "Hôm nay" : WEEKDAY_NAMES[day.weekday];
  const label = `${name} ${day.dayOfMonth}/${month}`;
  const slot = first ? toSlot(first) : null;
  const more = Math.max(0, inDay.length - 1);

  return { key: day.dayKey, label, isToday: day.isToday, slot, more };
}

/**
 * @param input - video đã xếp nhóm và bây giờ
 * @returns 7 ngày và các video hẹn xa hơn; bỏ Short và ngày đã qua
 */
export function buildCalendar({ items, now }: { items: HubItem[]; now: Date }): HubCalendar {
  const today = vnDayIndex(now);
  const dayOf = (item: HubItem) => vnDayIndex(new Date(item.video.publishAt!)) - today;
  const scheduled = items
    .filter((item) => item.video.publishAt && !item.video.shortClip)
    .sort((a, b) => Date.parse(a.video.publishAt!) - Date.parse(b.video.publishAt!));
  const toDay = (day: ScheduleDay, index: number): HubDay => {
    const inDay = scheduled.filter((item) => dayOf(item) === index);

    return dayCell(day, inDay);
  };
  const strip = scheduleStrip([], now, CALENDAR_DAYS);
  const days = strip.map(toDay);
  const beyond = scheduled.filter((item) => dayOf(item) >= CALENDAR_DAYS);
  const later = beyond.map(toSlot);

  return { days, later };
}
