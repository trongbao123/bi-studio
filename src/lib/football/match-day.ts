import { VN_OFFSET_HOURS } from "../home/constants/home.constant";
import { MS_PER_DAY, MS_PER_HOUR } from "../video-highlights";
import { MATCH_DAY_LOOKBACK_DAYS } from "./constants/news.constant";
import type { FootballArticle } from "./feed";
import { detectFootballTeams } from "./teams";

const DATED = /(?:tối|chiều|đêm|sáng|trưa|ngày|hôm)\s+(\d{1,2})[/.-](\d{1,2})(?![/.-]?\d)/giu;

const twoDigits = (value: string) => value.padStart(2, "0");

/**
 * Ngày đấu `dd/mm` mà bài nêu rõ, trong vài ngày trước lúc đăng; không chắc thì rỗng.
 *
 * @remarks Chỉ đọc ngày viết thẳng kiểu Việt; không đoán từ thứ trong tuần hay chữ "hôm qua".
 */
export function matchDayOf({ body, summary, publishedAt }: FootballArticle): string {
  const vietnamInstant = publishedAt.getTime() + VN_OFFSET_HOURS * MS_PER_HOUR;
  const local = new Date(vietnamInstant);
  const today = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  for (const [, day, month] of (body || summary).matchAll(DATED)) {
    const monthIndex = Number(month) - 1;
    const year = monthIndex > local.getUTCMonth() ? local.getUTCFullYear() - 1 : local.getUTCFullYear();
    const stated = Date.UTC(year, monthIndex, Number(day));
    const age = (today - stated) / MS_PER_DAY;
    if (age >= 0 && age <= MATCH_DAY_LOOKBACK_DAYS) {
      const paddedDay = twoDigits(day);
      const paddedMonth = twoDigits(month);
      const dayMonth = `${paddedDay}/${paddedMonth}`;

      return dayMonth;
    }
  }

  return "";
}

/** Cặp đội của tiêu đề (không kể thứ tự), rỗng khi nhắc dưới hai đội. */
export function teamPairOf(title: string): string {
  const teams = detectFootballTeams(title);
  if (teams.length < 2) {
    return "";
  }

  const pair = teams.slice(0, 2).toSorted((left, right) => left.localeCompare(right));

  return pair.join("+");
}
