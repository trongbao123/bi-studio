import { VN_OFFSET_HOURS } from "../home/constants/home.constant";
import type { Dossier, DossierSource } from "../story/history-types";
import { MS_PER_HOUR } from "../video-highlights";
import { CONFIRMED_TITLE } from "./constants/match-scores.constant";
import { ARTICLE_MAX_CHARS, FPL_FIXTURES_URL, MAX_STORIES, MIN_STORIES, MIN_USEFUL_WORDS } from "./constants/news.constant";
import { SENSITIVE_WORDS } from "./constants/news-matching.constant";
import { stripScores } from "./dossier-scores";
import { FootballEdition } from "./enums/FootballEdition.enum";
import { NewsLang } from "./enums/NewsLang.enum";
import type { FootballArticle } from "./feed";
import { clipAtSentence, wordPattern } from "./feed-text";
import { footballResults, footballUpcoming, type PremierLeagueFixture, type PremierLeagueResult } from "./fixtures";
import type { ConfirmedMatch } from "./match-scores";
import { buildStory, type FootballStory, type IdentifiedArticle, type NewsWindow } from "./stories";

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

function earlierHint({ earlier }: FootballStory): string[] {
  if (!earlier) {
    return [];
  }

  const reference = earlier.id ? `[${earlier.id}] ` : "";
  const title = stripScores(earlier.title);

  return [`Có thể trùng bản trước: ${reference}${title}`];
}

function reportText({ title, summary, body }: FootballArticle): string {
  const headline = stripScores(title);
  const excerpt = clipAtSentence({ text: body || summary, max: ARTICLE_MAX_CHARS });
  const detail = stripScores(excerpt);
  const punctuated = /[.?!…]$/.test(headline);
  const stop = punctuated ? "" : ".";
  const report = `${headline}${stop} ${detail}`;

  return report.trim();
}

function reportLine(article: IdentifiedArticle): string {
  const { id, outlet, publishedAt } = article;
  const published = vietnamMoment(publishedAt);
  const report = reportText(article);
  const line = `[${id}] ${published} · ${outlet}: ${report}`;

  return line;
}

function storySource(story: FootballStory): DossierSource {
  const { id, articles, outlets, lang } = story;
  const outletList = outlets.join(", ");
  const hint = earlierHint(story);
  const reports = articles.map(reportLine);
  const lines = [`Mã tin: ${id}`, `Báo đưa: ${outletList}. Giờ trong tin là giờ VN.`, "Trạng thái: chưa phân loại.", ...hint, ...reports];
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

function confirmedLine({ home, away, homeScore, awayScore, venueKnown, penalties, day, league, sources, articleIds }: ConfirmedMatch): string {
  const score = `${home} ${homeScore}-${awayScore} ${away}`;
  const shootout = penalties ? [`luân lưu ${penalties.home}-${penalties.away}`] : [];
  const competition = league ? [league] : [];
  const venue = venueKnown ? [] : ["không rõ đội nào đá sân nhà"];
  const facts = [`ngày ${day}`, "đã kết thúc", ...shootout, ...competition, ...venue].join(", ");
  const outlets = sources.join(", ");
  const ids = articleIds.join(", ");
  const line = `${score} (${facts}; báo: ${outlets}; mã bài: ${ids})`;

  return line;
}

function confirmedSources({ results, stories }: { results: ConfirmedMatch[]; stories: FootballStory[] }): DossierSource[] {
  if (results.length === 0) {
    return [];
  }

  const idLists = results.map((result) => result.articleIds);
  const citedIds = idLists.flat();
  const cited = new Set(citedIds);
  const articles = stories.flatMap((story) => story.articles);
  const source = articles.find((article) => cited.has(article.id)) ?? articles[0];
  const text = results.map(confirmedLine).join("\n");

  return [{ kind: "web", lang: NewsLang.VI, title: CONFIRMED_TITLE, url: source?.url ?? FPL_FIXTURES_URL, text }];
}

function isSensitive({ title, summary, body = "" }: FootballArticle): boolean {
  return SENSITIVE.test(`${title} . ${summary} . ${body}`);
}

function withoutSensitive(story: FootballStory): FootballStory[] {
  const allowed = story.articles.filter((article) => !isSensitive(article));
  if (allowed.length === story.articles.length) {
    return [story];
  }
  if (allowed.length === 0) {
    return [];
  }

  const rebuilt = buildStory(allowed);

  return [{ ...rebuilt, earlier: story.earlier }];
}

/** Tin được phép vào khung: tập hài bỏ từng bài đụng chuyện đau buồn hay miệt thị, giữ phần còn lại của tin. */
export function selectFootballStories({ stories, edition }: { stories: FootballStory[]; edition: FootballEdition }): FootballStory[] {
  if (edition !== FootballEdition.COMEDY) {
    return stories;
  }

  return stories.flatMap(withoutSensitive);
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
  confirmedResults?: ConfirmedMatch[];
}

/** Hồ sơ của một khung: tối đa 25 tin đã gỡ tỉ số, kết quả đã xác nhận, kết quả và lịch Ngoại hạng Anh từ FPL. */
export function buildFootballDossier({ date, edition, window, stories, fixtures, now, reportedResults, confirmedResults = [] }: DossierRequest): Dossier {
  const [year, month, day] = date.split("-");
  const topic = `${EDITION_TOPICS[edition]} ${day}/${month}/${year}`;
  const news = selectFootballStories({ stories, edition }).slice(0, MAX_STORIES).map(storySource);
  const results = footballResults({ fixtures, window, reported: reportedResults }).map(resultLine);
  const upcoming = footballUpcoming({ fixtures, window }).map(upcomingLine);
  const resultSources = fplSource({ title: "Kết quả Ngoại hạng Anh", lines: results });
  const upcomingSources = fplSource({ title: "Lịch Ngoại hạng Anh", lines: upcoming });
  const confirmed = confirmedSources({ results: confirmedResults, stories });
  const sources = [...news, ...confirmed, ...resultSources, ...upcomingSources];
  const fetchedAt = now.toISOString();

  return { topic, sources, fetchedAt };
}
