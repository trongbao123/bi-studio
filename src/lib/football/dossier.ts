import { VN_OFFSET_HOURS } from "../home/constants/home.constant";
import type { Dossier, DossierSource } from "../story/history-types";
import { MS_PER_HOUR } from "../video-highlights";
import { FPL_FIXTURES_URL, MAX_STORIES, MIN_STORIES, MIN_USEFUL_WORDS } from "./constants/news.constant";
import { SENSITIVE_WORDS } from "./constants/news-matching.constant";
import { stripScores } from "./dossier-scores";
import { FootballEdition } from "./enums/FootballEdition.enum";
import { FootballTopic } from "./enums/FootballTopic.enum";
import { NewsLang } from "./enums/NewsLang.enum";
import type { FootballArticle } from "./feed";
import { wordPattern } from "./feed-text";
import { footballResults, footballUpcoming, type PremierLeagueFixture, type PremierLeagueResult } from "./fixtures";
import type { FootballStory, NewsWindow } from "./stories";

export { stripScores } from "./dossier-scores";

const EDITION_TOPICS: Readonly<Record<FootballEdition, string>> = {
  [FootballEdition.MORNING]: "Bản tin bóng đá sáng",
  [FootballEdition.EVENING]: "Bản tin bóng đá tối",
  [FootballEdition.COMEDY]: "Tập hài bóng đá",
};
const SENSITIVE = wordPattern(SENSITIVE_WORDS);

function vietnamTime(date: Date): { clock: string; day: string } {
  const vietnamInstant = date.getTime() + VN_OFFSET_HOURS * MS_PER_HOUR;
  const iso = new Date(vietnamInstant).toISOString();
  const clock = iso.slice(11, 16);
  const day = `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

  return { clock, day };
}

function vietnamMoment(date: Date): string {
  const { clock, day } = vietnamTime(date);

  return `${clock} ngày ${day}`;
}

function transferStatus({ topics, official }: FootballStory): string[] {
  if (!topics.includes(FootballTopic.TRANSFER)) {
    return [];
  }

  const status = official ? "Trạng thái: báo nêu đã chính thức." : "Trạng thái: chưa chính thức, là tin đồn, phải nói kèm tên báo.";

  return [status];
}

function reportText({ title, summary, body }: FootballArticle): string {
  const headline = stripScores(title);
  const detail = stripScores(body || summary);
  const punctuated = /[.?!…]$/.test(headline);
  const stop = punctuated ? "" : ".";
  const report = `${headline}${stop} ${detail}`;

  return report.trim();
}

function reportLine(article: FootballArticle): string {
  const report = reportText(article);
  const line = `${article.outlet}: ${report}`;

  return line;
}

function storySource(story: FootballStory): DossierSource {
  const { articles, outlets, publishedAt, lang, update } = story;
  const outletList = outlets.join(", ");
  const published = vietnamMoment(publishedAt);
  const status = transferStatus(story);
  const followUp = update ? ["Chủ đề này đã đưa ở bản trước, chỉ nói phần diễn biến mới."] : [];
  const reports = articles.map(reportLine);
  const lines = [`Báo đưa: ${outletList}.`, `Đăng: ${published} (giờ VN).`, ...status, ...followUp, ...reports];
  const text = lines.join("\n");
  const title = stripScores(story.title);
  const [{ url }] = articles;

  return { kind: "web", lang, title, url, text };
}

function resultLine({ home, away, homeScore, awayScore, kickoff }: PremierLeagueResult): string {
  const when = vietnamMoment(kickoff);

  return `${home} ${homeScore}-${awayScore} ${away} (${when}, đã kết thúc)`;
}

function upcomingLine({ home, away, kickoff }: PremierLeagueFixture): string {
  const when = vietnamMoment(kickoff);

  return `${home} gặp ${away} (${when})`;
}

function fplSource({ title, lines }: { title: string; lines: string[] }): DossierSource[] {
  if (lines.length === 0) {
    return [];
  }

  const text = lines.join("\n");

  return [{ kind: "web", lang: NewsLang.VI, title, url: FPL_FIXTURES_URL, text }];
}

function isSensitive({ articles }: FootballStory): boolean {
  const texts = articles.map(({ title, summary, body = "" }) => `${title} . ${summary} . ${body}`);

  return texts.some((text) => SENSITIVE.test(text));
}

/** Tin được phép vào khung: tập hài không đụng chuyện đau buồn hay miệt thị. */
export function selectFootballStories({ stories, edition }: { stories: FootballStory[]; edition: FootballEdition }): FootballStory[] {
  if (edition !== FootballEdition.COMEDY) {
    return stories;
  }

  return stories.filter((story) => !isSensitive(story));
}

/** Số từ tư liệu (tít và thân bài đã gỡ tỉ số) của các tin vào hồ sơ, để co độ dài kịch bản. */
export function footballUsefulWords(stories: FootballStory[]): number {
  const articles = stories.slice(0, MAX_STORIES).flatMap((story) => story.articles);
  const words = articles.map((article) => reportText(article).split(/\s+/).length);

  return words.reduce((total, count) => total + count, 0);
}

/** Đủ tin và đủ tư liệu để làm một bản hay phải bỏ khung. */
export function hasEnoughFootballNews(stories: FootballStory[]): boolean {
  return stories.length >= MIN_STORIES && footballUsefulWords(stories) >= MIN_USEFUL_WORDS;
}

interface DossierRequest {
  date: string;
  edition: FootballEdition;
  window: NewsWindow;
  stories: FootballStory[];
  fixtures: PremierLeagueFixture[];
  now: Date;
  reportedResults?: number[];
}

/** Hồ sơ của một khung: tối đa 25 tin đã gỡ tỉ số, cộng kết quả và lịch Ngoại hạng Anh từ FPL. */
export function buildFootballDossier({ date, edition, window, stories, fixtures, now, reportedResults }: DossierRequest): Dossier {
  const [year, month, day] = date.split("-");
  const topic = `${EDITION_TOPICS[edition]} ${day}/${month}/${year}`;
  const news = selectFootballStories({ stories, edition }).slice(0, MAX_STORIES).map(storySource);
  const results = footballResults({ fixtures, window, reported: reportedResults }).map(resultLine);
  const upcoming = footballUpcoming({ fixtures, window }).map(upcomingLine);
  const resultSources = fplSource({ title: "Kết quả Ngoại hạng Anh", lines: results });
  const upcomingSources = fplSource({ title: "Lịch Ngoại hạng Anh", lines: upcoming });
  const sources = [...news, ...resultSources, ...upcomingSources];
  const fetchedAt = now.toISOString();

  return { topic, sources, fetchedAt };
}
