import { clockVn } from "@/lib/home-schedule";

const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const MS_PER_MINUTE = SECONDS_PER_MINUTE * MS_PER_SECOND;
const SECONDS_PER_HOUR = 3600;
const PAD = 2;

/**
 * Giờ:phút:giây của một vị trí trên video.
 *
 * @param totalSeconds - Số giây.
 * @returns "1:31:12" hoặc "19:00".
 */
export function positionText(totalSeconds: number): string {
  const rounded = Math.round(totalSeconds);
  const hours = Math.floor(rounded / SECONDS_PER_HOUR);
  const withinHour = rounded % SECONDS_PER_HOUR;
  const minutes = Math.floor(withinHour / SECONDS_PER_MINUTE);
  const seconds = String(rounded % SECONDS_PER_MINUTE).padStart(PAD, "0");
  const paddedMinutes = String(minutes).padStart(PAD, "0");
  const text = hours > 0 ? `${hours}:${paddedMinutes}:${seconds}` : `${minutes}:${seconds}`;

  return text;
}

/**
 * Độ dài một khoảng ngắn.
 *
 * @param milliseconds - Số mili giây.
 * @returns "2 phút 10 giây" hoặc "20 giây".
 */
export function spanText(milliseconds: number): string {
  const wholeSeconds = Math.round(milliseconds / MS_PER_SECOND);
  const seconds = Math.max(0, wholeSeconds);
  const minutes = Math.floor(seconds / SECONDS_PER_MINUTE);
  const rest = seconds % SECONDS_PER_MINUTE;
  const text = minutes === 0 ? `${seconds} giây` : `${minutes} phút ${rest} giây`;

  return text;
}

/**
 * Số phút giữa hai mốc đã đo.
 *
 * @param range - Mốc đầu (ISO) và mốc cuối (ISO hoặc mili giây).
 * @returns "26 phút", null khi thiếu mốc.
 */
export function minutesText({ from, to }: { from: string | undefined; to: string | number | undefined }): string | null {
  if (!from || to === undefined) return null;

  const end = typeof to === "number" ? to : Date.parse(to);
  const elapsed = end - Date.parse(from);
  if (!Number.isFinite(elapsed) || elapsed < 0) return null;

  const minutes = Math.round(elapsed / MS_PER_MINUTE);
  const text = minutes > 0 ? `${minutes} phút` : "dưới 1 phút";

  return text;
}

/**
 * Giờ Việt Nam của một mốc.
 *
 * @param at - Mốc ISO.
 * @returns "HH:mm", null khi không đọc được.
 */
export function clockOf(at: string | undefined): string | null {
  const time = at ? Date.parse(at) : Number.NaN;
  const clock = Number.isFinite(time) ? clockVn(new Date(time)) : null;

  return clock;
}
