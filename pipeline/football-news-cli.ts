import { FootballEdition } from "@/lib/football/enums/FootballEdition.enum";
import type { NewsWindow } from "@/lib/football/stories";
import { collectFootballNews, type FeedReport } from "./football-news";

function feedLine({ report, window }: { report: FeedReport; window: NewsWindow }): string {
  const { id, articles, skipped, error } = report;
  const inWindow = articles.filter((article) => article.publishedAt >= window.start && article.publishedAt <= window.end).length;
  const groups = Object.entries(Object.groupBy(skipped, (entry) => entry.reason));
  const counts = groups.map(([reason, entries]) => `${reason}=${entries.length}`);
  const skippedText = counts.join(" ");
  const failure = error ? `, LỖI ${error}` : "";

  return `${id}: bóng đá ${articles.length}, trong cửa sổ ${inWindow}, bỏ ${skippedText}${failure}`;
}

async function printFootballDossier(): Promise<void> {
  const [date, editionText] = process.argv.slice(2);
  const edition = Object.values(FootballEdition).find((value) => value === editionText);
  if (!date || !edition) {
    throw new Error("Cách dùng: football-news-cli.ts <YYYY-MM-DD> <sang|toi|hai>");
  }

  const { window, feeds, stories, fixtures, dossier, enough } = await collectFootballNews({ date, edition, used: [] });
  const range = `${window.start.toISOString()} → ${window.end.toISOString()}`;
  console.log(`Cửa sổ: ${range}`);
  for (const report of feeds) {
    const line = feedLine({ report, window });
    console.log(line);
  }
  const usable = enough ? "đủ" : "KHÔNG đủ, bỏ khung";
  console.log(`Tin sau gộp: ${stories.length} (${usable}); trận FPL: ${fixtures.length}`);
  console.log(`\n# ${dossier.topic}`);
  for (const [index, { title, url, text }] of dossier.sources.entries()) {
    console.log(`\n## ${index + 1}. ${title}\n${url}\n${text}`);
  }
}

void printFootballDossier();
