/** Dải lịch đăng và nhãn giờ đăng cho màn "Hôm nay". Thuần, tính theo giờ Việt Nam (UTC+7, không đổi giờ mùa hè). */

const MS_PER_HOUR = 3_600_000;
const VN_UTC_OFFSET_HOURS = 7;
const VN_OFFSET_MS = VN_UTC_OFFSET_HOURS * MS_PER_HOUR;
const DAY_MS = 86_400_000;
const WEEKDAY_VN = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"] as const;
export const SCHEDULE_DAYS = 7;

export type ScheduleDay = {
  /** yyyy-mm-dd theo giờ Việt Nam. */
  dayKey: string;
  weekday: (typeof WEEKDAY_VN)[number];
  dayOfMonth: number;
  count: number;
  /** Ngày không có video nào hẹn đăng — kênh cần 1 video/ngày nên phải đánh dấu. */
  empty: boolean;
  isToday: boolean;
};

function vnDayStartMs(date: Date): number {
  return Math.floor((date.getTime() + VN_OFFSET_MS) / DAY_MS) * DAY_MS;
}

function dayKeyOf(vnDayStart: number): string {
  return new Date(vnDayStart).toISOString().slice(0, 10);
}

/** Đếm video hẹn đăng theo từng ngày trong `days` ngày kể từ hôm nay; giờ ngoài khung (đã qua / quá xa) bị bỏ. */
export function scheduleStrip(publishAts: Date[], now: Date, days: number = SCHEDULE_DAYS): ScheduleDay[] {
  const firstDay = vnDayStartMs(now);
  const counts = new Array<number>(days).fill(0);
  for (const at of publishAts) {
    const index = Math.round((vnDayStartMs(at) - firstDay) / DAY_MS);
    if (index >= 0 && index < days) counts[index] = (counts[index] ?? 0) + 1;
  }
  return counts.map((count, index) => {
    const dayStart = firstDay + index * DAY_MS;
    const shifted = new Date(dayStart);
    return { dayKey: dayKeyOf(dayStart), weekday: WEEKDAY_VN[shifted.getUTCDay()] ?? "CN", dayOfMonth: shifted.getUTCDate(), count, empty: count === 0, isToday: index === 0 };
  });
}

/**
 * Số thứ tự ngày theo giờ Việt Nam — hai thời điểm cùng ngày thì cùng số.
 * @param date - thời điểm
 * @returns số ngày kể từ mốc epoch theo giờ Việt Nam
 */
export function vnDayIndex(date: Date): number {
  return vnDayStartMs(date) / DAY_MS;
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/**
 * Giờ:phút theo giờ Việt Nam.
 * @param date - thời điểm
 * @returns chữ giờ, vd "19:00"
 */
export function clockVn(date: Date): string {
  const shifted = new Date(date.getTime() + VN_OFFSET_MS);
  return `${pad2(shifted.getUTCHours())}:${pad2(shifted.getUTCMinutes())}`;
}

/** "Hôm nay 20:00" / "Ngày mai 20:00" / "T3 15/12 20:00" — hoặc báo chưa hẹn giờ / đã quá giờ hẹn. */
export function describePublishAt(publishAt: Date | null, now: Date): string {
  if (!publishAt) return "Chưa hẹn giờ";
  const time = clockVn(publishAt);
  if (publishAt.getTime() <= now.getTime()) return `Đã quá giờ hẹn (${time})`;
  const dayOffset = Math.round((vnDayStartMs(publishAt) - vnDayStartMs(now)) / DAY_MS);
  if (dayOffset === 0) return `Hôm nay ${time}`;
  if (dayOffset === 1) return `Ngày mai ${time}`;
  const shifted = new Date(publishAt.getTime() + VN_OFFSET_MS);
  return `${WEEKDAY_VN[shifted.getUTCDay()]} ${shifted.getUTCDate()}/${shifted.getUTCMonth() + 1} ${time}`;
}
