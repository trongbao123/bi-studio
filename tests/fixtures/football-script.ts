import { NewsLang } from "@/lib/football/enums/NewsLang.enum";
import type { PremierLeagueResult } from "@/lib/football/fixtures";
import type { FootballStory } from "@/lib/football/stories";

/** Câu có thật trong thân bài của tin số `n`. */
export const factOf = (n: number) => `Ban lãnh đạo đội bóng số ${n} vừa công bố kế hoạch mới cho mùa giải`;

/** Câu trích hợp lệ cho một bài. */
export const quoteOf = (n: number) => ({ articleId: `b${n}`, quote: factOf(n) });

/** Tin giả số `n`, một bài. */
export function story(n: number): FootballStory {
  const publishedAt = new Date("2026-12-23T00:00:00Z");
  const article = {
    id: `b${n}`, sourceId: "bbc", outlet: "BBC", lang: NewsLang.EN, title: `Chuyện số ${n} ở làng bóng`, summary: "",
    body: `${factOf(n)}. Người hâm mộ đang chờ thêm thông tin trong vài ngày tới.`, url: `https://www.bbc.com/sport/${n}`, publishedAt,
  };

  return { id: `t${n}`, title: article.title, lang: NewsLang.EN, articles: [article], outlets: ["BBC"], publishedAt };
}

/** Kết quả FPL giả. */
export function result({ home, away, homeScore, awayScore, id = 1 }: { home: string; away: string; homeScore: number; awayScore: number; id?: number }): PremierLeagueResult {
  return { id, kickoff: new Date("2026-12-22T19:00:00Z"), finished: true, started: true, home, away, homeScore, awayScore };
}
