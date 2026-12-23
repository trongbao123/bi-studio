import { MAX_STORIES } from "@/lib/football/constants/news.constant";
import { FootballEdition } from "@/lib/football/enums/FootballEdition.enum";
import { toUsedStory, type NewsWindow } from "@/lib/football/stories";
import { collectFootballNews, type FeedReport } from "./football-news";

const MS_PER_SECOND = 1000;

type FootballNews = Awaited<ReturnType<typeof collectFootballNews>>;

function feedLine({ report, window }: { report: FeedReport; window: NewsWindow }): string {
  const { id, articles, skipped, error } = report;
  const inWindow = articles.filter((article) => article.publishedAt >= window.start && article.publishedAt <= window.end).length;
  const groups = Object.entries(Object.groupBy(skipped, (entry) => entry.reason));
  const counts = groups.map(([reason, entries]) => `${reason}=${entries.length}`);
  const skippedText = counts.join(" ");
  const failure = error ? `, LỖI ${error}` : "";

  return `${id}: bóng đá ${articles.length}, trong cửa sổ ${inWindow}, bỏ ${skippedText}${failure}`;
}

async function collectAfterMorning({ date, edition }: { date: string; edition: FootballEdition }) {
  const morning = edition === FootballEdition.EVENING ? await collectFootballNews({ date, edition: FootballEdition.MORNING, used: [] }) : null;
  const used = morning?.stories.slice(0, MAX_STORIES).map(toUsedStory) ?? [];
  const reportedResults = morning?.resultIds;
  const news = await collectFootballNews({ date, edition, used, reportedResults });

  return { news, usedCount: used.length };
}

function printSummary({ window, feeds, stories, pages, fixtures, enough, usefulWords }: FootballNews): void {
  const range = `${window.start.toISOString()} → ${window.end.toISOString()}`;
  console.log(`Cửa sổ: ${range}`);
  for (const report of feeds) {
    const line = feedLine({ report, window });
    console.log(line);
  }
  for (const [outlet, { requested, loaded }] of Object.entries(pages)) {
    console.log(`trang ${outlet}: ${loaded}/${requested}`);
  }
  const usable = enough ? "đủ" : "KHÔNG đủ, bỏ khung";
  console.log(`Tin sau gộp: ${stories.length} (${usable}); từ hữu ích: ${usefulWords}; trận FPL: ${fixtures.length}`);
}

async function printFootballDossier(): Promise<void> {
  const [date, editionText] = process.argv.slice(2);
  const edition = Object.values(FootballEdition).find((value) => value === editionText);
  if (!date || !edition) {
    throw new Error("Cách dùng: football-news-cli.ts <YYYY-MM-DD> <sang|toi|hai>");
  }

  const started = performance.now();
  const { news, usedCount } = await collectAfterMorning({ date, edition });
  const elapsed = performance.now() - started;
  const seconds = Math.round(elapsed / MS_PER_SECOND);

  printSummary(news);
  console.log(`Đã trừ ${usedCount} tin bản sáng; chạy ${seconds} giây`);
  console.log(`\n# ${news.dossier.topic}`);
  for (const [index, { title, url, text }] of news.dossier.sources.entries()) {
    console.log(`\n## ${index + 1}. ${title}\n${url}\n${text}`);
  }
}

void printFootballDossier();
