import { clockVn, type ScheduleDay, scheduleStrip, vnDayIndex } from "@/lib/home-schedule";
import { RenderStatus } from "./[id]/timeline/enums/RenderStatus.enum";
import { CALENDAR_DAYS } from "./constants/video-hub.constant";
import { HubGroup } from "./enums/HubGroup.enum";
import { HubTone } from "./enums/HubTone.enum";
import type { HubItem } from "./hub-model";
import { buildPercent, chapterLabel, dayMonth, hasStatus } from "./hub-row";

const WEEKDAY_NAMES = { CN: "CN", T2: "Thứ 2", T3: "Thứ 3", T4: "Thứ 4", T5: "Thứ 5", T6: "Thứ 6", T7: "Thứ 7" };

/** Một video hẹn đăng. */
export interface HubPublishSlot {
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
  /** Video trong ngày, sớm trước. */
  slots: HubPublishSlot[];
}

/** Lịch đăng. */
export interface HubCalendar {
  /** 7 ngày kể từ hôm nay. */
  days: HubDay[];
  /** Video hẹn sau 7 ngày. */
  later: HubPublishSlot[];
}

interface ScheduledItem {
  item: HubItem;
  at: Date;
}

function slotState({ item: { video, group, wait }, isOnAir }: { item: HubItem; isOnAir: boolean }): { state: string; tone: HubTone } {
  if (wait) {
    return { state: "Chờ trình duyệt", tone: HubTone.Accent };
  }

  if (group === HubGroup.Waiting) {
    const state = video.hasExport ? "Chờ bạn xem" : "Bị giữ";

    return { state, tone: HubTone.Accent };
  }

  if (group === HubGroup.Running) {
    const state = hasStatus({ video, status: RenderStatus.Rendering }) ? `Đang dựng ${buildPercent(video)}%` : "Chờ dựng";

    return { state, tone: HubTone.Run };
  }

  if (group === HubGroup.Failed) {
    return { state: "Lỗi dựng", tone: HubTone.Bad };
  }

  if (group === HubGroup.Ready) {
    return { state: "Chờ đăng", tone: HubTone.Plain };
  }

  const state = isOnAir ? "Đã đăng" : "Đã lên lịch";

  return { state, tone: HubTone.Ok };
}

function toSlot({ item, at, now }: ScheduledItem & { now: Date }): HubPublishSlot {
  const time = clockVn(at);
  const date = dayMonth(at);
  const chapter = chapterLabel(item.video);
  const isOnAir = at.getTime() <= now.getTime();
  const status = slotState({ item, isOnAir });

  return { id: item.video.id, time, date, chapter, ...status };
}

function dayLabel(day: ScheduleDay): string {
  const month = Number(day.dayKey.split("-")[1]);
  const name = day.isToday ? "Hôm nay" : WEEKDAY_NAMES[day.weekday];

  return `${name} ${day.dayOfMonth}/${month}`;
}

/**
 * @param input - video đã xếp nhóm và bây giờ
 * @returns 7 ngày và các video hẹn xa hơn; bỏ Short và ngày đã qua
 */
export function buildCalendar({ items, now }: { items: HubItem[]; now: Date }): HubCalendar {
  const today = vnDayIndex(now);
  const longItems = items.filter((item) => !item.video.shortClip);
  const dated = longItems.flatMap((item): ScheduledItem[] => (item.video.publishAt ? [{ item, at: new Date(item.video.publishAt) }] : []));
  const scheduled = dated.toSorted((a, b) => a.at.getTime() - b.at.getTime());
  const placed = scheduled.map(({ item, at }) => ({ offset: vnDayIndex(at) - today, slot: toSlot({ item, at, now }) }));
  const slotsAt = (offset: number) => {
    const onDay = placed.filter((entry) => entry.offset === offset);

    return onDay.map((entry) => entry.slot);
  };
  const strip = scheduleStrip([], now, CALENDAR_DAYS);
  const days = strip.map((day, index) => ({ key: day.dayKey, label: dayLabel(day), isToday: day.isToday, slots: slotsAt(index) }));
  const later = placed.filter((entry) => entry.offset >= CALENDAR_DAYS).map((entry) => entry.slot);

  return { days, later };
}
