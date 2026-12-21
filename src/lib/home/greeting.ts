import {
  AFTERNOON_FROM_HOUR, EVENING_FROM_HOUR, GREETING_AFTERNOON, GREETING_EVENING, GREETING_MORNING, GREETING_NOON, MORNING_FROM_HOUR, MS_PER_HOUR,
  NOON_FROM_HOUR, VN_OFFSET_HOURS,
} from "./constants/home.constant";

/** Mốc giờ bắt đầu từng buổi, xếp từ muộn tới sớm; trước buổi sáng là buổi tối. */
const GREETING_STARTS: readonly { fromHour: number; text: string }[] = [
  { fromHour: EVENING_FROM_HOUR, text: GREETING_EVENING },
  { fromHour: AFTERNOON_FROM_HOUR, text: GREETING_AFTERNOON },
  { fromHour: NOON_FROM_HOUR, text: GREETING_NOON },
  { fromHour: MORNING_FROM_HOUR, text: GREETING_MORNING },
];

/**
 * Giờ trong ngày theo giờ Việt Nam.
 * @param now - bây giờ
 * @returns giờ 0–23
 */
function vnHourOf(now: Date): number {
  const offsetMs = VN_OFFSET_HOURS * MS_PER_HOUR;
  const shiftedMs = now.getTime() + offsetMs;
  const shifted = new Date(shiftedMs);

  return shifted.getUTCHours();
}

/**
 * Lời chào theo buổi trong ngày, giờ Việt Nam, không kèm tên.
 * @param now - bây giờ
 * @returns lời chào
 */
export function greetingOf(now: Date): string {
  const hour = vnHourOf(now);
  const matched = GREETING_STARTS.find((start) => hour >= start.fromHour);

  return matched?.text ?? GREETING_EVENING;
}
