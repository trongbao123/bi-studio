import { MS_PER_HOUR } from "../video-highlights";
import { DateHalf } from "./enums/DateHalf.enum";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const ZONE_HOURS: Readonly<Record<string, number>> = {
  GMT: 0, UT: 0, UTC: 0, Z: 0, BST: 1, EDT: -4, EST: -5, CDT: -5, CST: -6, MDT: -6, MST: -7, PDT: -7, PST: -8,
};
const MINUTES_PER_HOUR = 60;
const MS_PER_CLOCK_MINUTE = MS_PER_HOUR / MINUTES_PER_HOUR;
const VN_ZONE_MINUTES = 420;
const CENTURY = 2000;
const HALF_DAY_HOURS = 12;

interface DateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  zoneMinutes: number;
}

function toDate({ year, month, day, hour, minute, second, zoneMinutes }: DateParts): Date | null {
  const wallClock = Date.UTC(year, month, day, hour, minute, second);
  const local = new Date(wallClock);
  const given = [month, day, hour, minute, second];
  const actual = [local.getUTCMonth(), local.getUTCDate(), local.getUTCHours(), local.getUTCMinutes(), local.getUTCSeconds()];
  const exists = given.every((value, index) => value === actual[index]);
  if (!exists) {
    return null;
  }

  const instant = wallClock - zoneMinutes * MS_PER_CLOCK_MINUTE;

  return new Date(instant);
}

function zoneMinutesOf(zone: string): number | null {
  const offset = /^([+-])(\d{2}):?(\d{2})$/.exec(zone);
  if (!offset) {
    const name = zone.toUpperCase();

    return name in ZONE_HOURS ? ZONE_HOURS[name] * MINUTES_PER_HOUR : null;
  }

  const [, sign, hours, minutes] = offset;
  const total = Number(hours) * MINUTES_PER_HOUR + Number(minutes);

  return sign === "-" ? -total : total;
}

function parseRfc822(tokens: string[]): Date | null {
  const [dayText = "", monthText = "", yearText = "", clockText = "", zoneText = ""] = tokens;
  const month = MONTHS.indexOf(monthText.toLowerCase());
  const clock = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(clockText);
  const zoneMinutes = zoneMinutesOf(zoneText);
  const numericDate = /^\d{1,2}$/.test(dayText) && /^(\d{2}|\d{4})$/.test(yearText);
  const readable = numericDate && month >= 0;
  const complete = readable && clock !== null;
  if (!complete || zoneMinutes === null) {
    return null;
  }

  const shortYear = yearText.length === 2;
  const century = shortYear ? CENTURY : 0;
  const year = century + Number(yearText);
  const day = Number(dayText);
  const [hour, minute, second] = [clock[1], clock[2], clock[3] ?? "0"].map(Number);

  return toDate({ year, month, day, hour, minute, second, zoneMinutes });
}

function parseVietnamClock(tokens: string[]): Date | null {
  const [dateText = "", clockText = "", half = ""] = tokens;
  const date = /^(\d{1,2})\/(\d{1,2})\/(\d{4}),?$/.exec(dateText);
  const clock = /^(\d{1,2}):(\d{2}):(\d{2})$/.exec(clockText);
  const meridiem = Object.values(DateHalf).find((value) => value === half.toUpperCase());
  const clockHour = Number(clock?.[1]);
  const validHour = clockHour >= 1 && clockHour <= HALF_DAY_HOURS;
  const shaped = date !== null && clock !== null;
  const readable = shaped && validHour;
  if (!readable || !meridiem) {
    return null;
  }

  const [, monthText, dayText, yearText] = date;
  const afternoon = meridiem === DateHalf.PM ? HALF_DAY_HOURS : 0;
  const hour = (clockHour % HALF_DAY_HOURS) + afternoon;
  const year = Number(yearText);
  const month = Number(monthText) - 1;
  const day = Number(dayText);
  const minute = Number(clock[2]);
  const second = Number(clock[3]);

  return toDate({ year, month, day, hour, minute, second, zoneMinutes: VN_ZONE_MINUTES });
}

/**
 * Ngày đăng của một bài: RFC 822 (năm 2 hoặc 4 số) hoặc `M/D/YYYY h:mm:ss AM|PM` giờ VN; không đọc được → null.
 *
 * @remarks Không dùng `Date.parse` cho dạng không chuẩn: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Date/parse
 */
export function parseFeedDate(raw: string): Date | null {
  const tokens = raw.trim().split(/\s+/);
  const weekday = /^[a-z]+,$/i.test(tokens[0]);
  const rest = weekday ? tokens.slice(1) : tokens;

  return rest[0]?.includes("/") ? parseVietnamClock(rest) : parseRfc822(rest);
}
