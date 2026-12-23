import { VN_OFFSET_HOURS } from "../home/constants/home.constant";
import { MS_PER_DAY, MS_PER_HOUR } from "../video-highlights";
import { DATE_LIKE, DAY_BEFORE, ON_WEEKDAY, SAME_DAY, WEEKDAYS } from "./constants/match-scores.constant";
import type { FootballArticle } from "./feed";
import { matchDayOf } from "./match-day";

/** Số thứ tự ngày theo giờ VN của một thời điểm. */
export function vietnamDayNumber(instant: Date): number {
  const shifted = instant.getTime() + VN_OFFSET_HOURS * MS_PER_HOUR;
  const day = Math.floor(shifted / MS_PER_DAY);

  return day;
}

/** Ngày `dd/mm` của một số thứ tự ngày. */
export function dayLabel(day: number): string {
  const iso = new Date(day * MS_PER_DAY).toISOString();
  const label = `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

  return label;
}

function statedDay({ dayMonth, publishedAt }: { dayMonth: string; publishedAt: Date }): number {
  const [day, month] = dayMonth.split("/").map(Number);
  const published = vietnamDayNumber(publishedAt);
  const year = publishedAt.getUTCFullYear();
  const sameYear = Date.UTC(year, month - 1, day) / MS_PER_DAY;
  const lastYear = Date.UTC(year - 1, month - 1, day) / MS_PER_DAY;

  return sameYear <= published ? sameYear : lastYear;
}

function weekdayDay({ weekday, publishedAt }: { weekday: string; publishedAt: Date }): number {
  const published = Math.floor(publishedAt.getTime() / MS_PER_DAY);
  const back = (publishedAt.getUTCDay() - WEEKDAYS.indexOf(weekday) + WEEKDAYS.length) % WEEKDAYS.length;
  const day = published - back;

  return day;
}

/** Ngày đá mà một câu nêu; `stale` khi câu nêu một ngày không thuộc vài hôm trước lúc đăng. */
export interface SentenceDay {
  /** Số thứ tự ngày, `null` khi câu không nói. */
  day: number | null;
  /** Câu nói một ngày quá cũ hoặc không đọc được. */
  stale: boolean;
}

function writtenDay({ plain, article }: { plain: string; article: FootballArticle }): SentenceDay {
  const stated = { ...article, summary: "", body: plain };
  const dayMonth = matchDayOf(stated);
  if (dayMonth === "") {
    return { day: null, stale: true };
  }

  const day = statedDay({ dayMonth, publishedAt: article.publishedAt });

  return { day, stale: false };
}

function relativeDay({ plain, publishedAt }: { plain: string; publishedAt: Date }): number | null {
  if (SAME_DAY.test(plain)) {
    return vietnamDayNumber(publishedAt);
  }
  if (DAY_BEFORE.test(plain)) {
    return vietnamDayNumber(publishedAt) - 1;
  }

  const weekday = ON_WEEKDAY.exec(plain)?.[1];

  return weekday ? weekdayDay({ weekday, publishedAt }) : null;
}

/** Đọc ngày đá ngay trong câu nêu tỉ số: ngày viết số, chữ "tối nay", "hôm qua" hay thứ tiếng Anh. */
export function sentenceDay({ sentence, article }: { sentence: string; article: FootballArticle }): SentenceDay {
  const plain = sentence.replace(/[()]/g, "");
  if (DATE_LIKE.test(plain)) {
    return writtenDay({ plain, article });
  }

  const day = relativeDay({ plain, publishedAt: article.publishedAt });

  return { day, stale: false };
}
