import { VN_OFFSET_HOURS } from "../home/constants/home.constant";
import { MS_PER_DAY, MS_PER_HOUR } from "../video-highlights";
import { MATCH_DAY_LOOKBACK_DAYS, MATCH_LEAD_CHARS } from "./constants/news.constant";
import { FootballTopic } from "./enums/FootballTopic.enum";
import type { FootballArticle } from "./feed";
import { titleSignature } from "./stories-signature";
import { detectFootballTeams } from "./teams";

const DATED = /(?:tối|chiều|đêm|sáng|trưa|ngày|hôm)(?:\s+nay)?\s+(\d{1,2})[/.-](\d{1,2})(?:[/.-]20\d{2})?(?![/.-]?\d)/giu;
const SCORE_LINE = /(?<![\p{N}\-.])\d-\d(?![\p{N}\-]|\.\p{N})/u;
const LEAP_YEAR = 2000;

/** Cặp đội và ngày đấu `dd/mm` của một bài tường thuật trận. */
export interface MatchKey {
  pair: string;
  day: string;
}

const twoDigits = (value: string) => value.padStart(2, "0");

/**
 * Ngày đấu `dd/mm` mà bài nêu rõ, trong vài ngày trước lúc đăng; nêu nhiều ngày khác nhau hay không nêu thì rỗng.
 *
 * @remarks Chỉ đọc ngày viết thẳng kiểu Việt; không đoán từ thứ trong tuần hay chữ "hôm qua".
 */
export function matchDayOf({ body, summary, publishedAt }: FootballArticle): string {
  const vietnamInstant = publishedAt.getTime() + VN_OFFSET_HOURS * MS_PER_HOUR;
  const local = new Date(vietnamInstant);
  const today = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  const found = new Set<string>();
  for (const [, day, month] of (body || summary).matchAll(DATED)) {
    const monthIndex = Number(month) - 1;
    const year = monthIndex > local.getUTCMonth() ? local.getUTCFullYear() - 1 : local.getUTCFullYear();
    const stated = Date.UTC(year, monthIndex, Number(day));
    const age = (today - stated) / MS_PER_DAY;
    if (age >= 0 && age <= MATCH_DAY_LOOKBACK_DAYS) {
      const paddedDay = twoDigits(day);
      const paddedMonth = twoDigits(month);
      found.add(`${paddedDay}/${paddedMonth}`);
    }
  }
  const [only = "", another] = found;

  return another ? "" : only;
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

const dayNumber = (dayMonth: string) => {
  const [day, month] = dayMonth.split("/").map(Number);

  return Date.UTC(LEAP_YEAR, month - 1, day) / MS_PER_DAY;
};

/** Hai ngày `dd/mm` cách nhau không quá một ngày, vì trận đêm khuya được báo ghi ngày khác nhau. */
export function adjacentDays({ first, second }: { first: string; second: string }): boolean {
  const gap = Math.abs(dayNumber(first) - dayNumber(second));
  const yearEnd = gap >= dayNumber("31/12") - dayNumber("01/01");

  return gap <= 1 || yearEnd;
}

/**
 * Khoá trận của bài tường thuật: đủ cặp đội, rõ ngày, có tỉ số hoặc tít nói kết quả, và tít không mang chuyện khác.
 *
 * @remarks Thiếu một điều thì null: bài được để thành tin riêng, không bao giờ bị bỏ.
 */
export function matchKeyOf(article: FootballArticle): MatchKey | null {
  const { title, summary, body } = article;
  const day = matchDayOf(article);
  const pair = teamPairOf(title) || teamPairOf(`${title} . ${summary}`);
  const { topics } = titleSignature(title);
  const otherStory = topics.some((topic) => topic !== FootballTopic.RESULT);
  const lead = (body || summary).slice(0, MATCH_LEAD_CHARS);
  const reportsMatch = topics.includes(FootballTopic.RESULT) || SCORE_LINE.test(lead);
  const complete = day !== "" && pair !== "";
  const usable = complete && reportsMatch;
  if (!usable || otherStory) {
    return null;
  }

  return { pair, day };
}
