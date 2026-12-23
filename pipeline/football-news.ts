import {
  ARTICLES_PER_STORY, FOOTBALL_FEEDS, FPL_BOOTSTRAP_URL, FPL_FIXTURES_URL, FUTURE_TOLERANCE_MS, MAX_STORIES, NEWS_FEED_MAX_BYTES, SPARE_STORIES,
} from "@/lib/football/constants/news.constant";
import { buildFootballDossier, footballUsefulWords, hasEnoughFootballNews, selectFootballStories } from "@/lib/football/dossier";
import type { FootballEdition } from "@/lib/football/enums/FootballEdition.enum";
import { FeedSkipReason } from "@/lib/football/enums/FeedSkipReason.enum";
import { parseFootballFeed, type FootballArticle, type NewsFeed, type ParsedFeed } from "@/lib/football/feed";
import type { ArticlePage } from "@/lib/football/feed-page";
import { footballResults, parsePremierLeagueFixtures, type PremierLeagueFixture } from "@/lib/football/fixtures";
import { teamPairOf } from "@/lib/football/match-day";
import { DropReason } from "@/lib/football/enums/DropReason.enum";
import { confirmFootballResults, unreportedResults } from "@/lib/football/match-scores";
import { arrangeFootballStories, buildStory, footballNewsWindow, mergeFootballStories, type FootballStory, type IdentifiedArticle, type NewsWindow, type UsedStory } from "@/lib/football/stories";
import { fetchNewsText } from "./football-news-fetch";
import { loadArticlePages, type PageStats } from "./football-news-pages";

export { fetchNewsText } from "./football-news-fetch";

/** Kết quả tải một feed; `error` khác null nghĩa là feed bị bỏ. */
export interface FeedReport extends ParsedFeed {
  id: string;
  error: string | null;
}

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Lịch và tỉ số Ngoại hạng Anh từ FPL. */
export async function fetchPremierLeagueFixtures(fetchImpl: typeof fetch = fetch): Promise<PremierLeagueFixture[]> {
  const [fixturesText, bootstrapText] = await Promise.all([
    fetchNewsText({ url: FPL_FIXTURES_URL, fetchImpl }),
    fetchNewsText({ url: FPL_BOOTSTRAP_URL, fetchImpl }),
  ]);
  const rows: unknown = JSON.parse(fixturesText);
  const bootstrap: unknown = JSON.parse(bootstrapText);

  return parsePremierLeagueFixtures({ rows, bootstrap });
}

interface FeedRequest {
  feed: NewsFeed;
  now: Date;
  fetchImpl: typeof fetch;
}

function warnSkipped({ id, skipped }: { id: string; skipped: ParsedFeed["skipped"] }): void {
  const broken = skipped.filter((entry) => entry.reason !== FeedSkipReason.NOT_FOOTBALL);
  for (const { reason, title } of broken) {
    console.warn(`⚠ ${id}: bỏ bài (${reason}) ${title}`);
  }
}

async function loadFeed({ feed, now, fetchImpl }: FeedRequest): Promise<FeedReport> {
  const { id, url } = feed;
  try {
    const xml = await fetchNewsText({ url, fetchImpl, maxBytes: NEWS_FEED_MAX_BYTES });
    const parsed = parseFootballFeed({ xml, feed, now });
    warnSkipped({ id, skipped: parsed.skipped });
    if (parsed.articles.length === 0) {
      console.warn(`⚠ ${id}: feed không có bài bóng đá nào`);
    }

    return { id, ...parsed, error: null };
  } catch (error) {
    const message = errorMessage(error);
    console.warn(`⚠ Bỏ feed ${id}: ${message}`);

    return { id, articles: [], skipped: [], error: message };
  }
}

async function loadFixtures(fetchImpl: typeof fetch): Promise<{ fixtures: PremierLeagueFixture[]; fixturesError: string | null }> {
  try {
    const fixtures = await fetchPremierLeagueFixtures(fetchImpl);

    return { fixtures, fixturesError: null };
  } catch (error) {
    const fixturesError = errorMessage(error);
    console.warn(`⚠ Không lấy được tỉ số FPL, bản này không nêu tỉ số: ${fixturesError}`);

    return { fixtures: [], fixturesError };
  }
}

type PageMap = Map<string, ArticlePage | null>;

function withRealDate({ article, pages, latest }: { article: FootballArticle; pages: PageMap; latest: number }): FootballArticle | null {
  const page = pages.get(article.url);
  const publishedAt = page?.publishedAt;
  if (!publishedAt || publishedAt.getTime() > latest) {
    return null;
  }

  return { ...article, publishedAt, body: page.body };
}

function redated({ articles, pages, now }: { articles: FootballArticle[]; pages: PageMap; now: Date }): FootballArticle[] {
  const latest = now.getTime() + FUTURE_TOLERANCE_MS;
  const dated = articles.map((article) => withRealDate({ article, pages, latest }));

  return dated.filter((article) => article !== null);
}

function leadArticles({ articles }: FootballStory): FootballArticle[] {
  const leads = articles.filter((article, index) => articles.findIndex((other) => other.outlet === article.outlet) === index);

  return leads.slice(0, ARTICLES_PER_STORY);
}

function withBody<Article extends FootballArticle>({ article, pages }: { article: Article; pages: PageMap }): Article {
  const body = article.body || pages.get(article.url)?.body;

  return body ? { ...article, body } : article;
}

function withStoryBodies({ story, pages }: { story: FootballStory; pages: PageMap }): FootballStory {
  const articles = story.articles.map((article) => withBody({ article, pages }));

  return { ...story, articles };
}

function outletStats({ articles, pages }: { articles: FootballArticle[]; pages: PageMap }): PageStats {
  const read = articles.filter((article) => pages.get(article.url)?.body);

  return { requested: articles.length, loaded: read.length };
}

function pageStats({ requested, pages }: { requested: FootballArticle[]; pages: PageMap }): Record<string, PageStats> {
  const groups = Object.entries(Object.groupBy(requested, (article) => article.sourceId));
  const toEntry = ([sourceId, articles = []]: [string, FootballArticle[] | undefined]) => [sourceId, outletStats({ articles, pages })] as const;
  const entries = groups.map(toEntry);

  return Object.fromEntries(entries);
}

interface StoryRequest {
  feeds: FeedReport[];
  window: NewsWindow;
  edition: FootballEdition;
  used: UsedStory[];
  now: Date;
  fetchImpl: typeof fetch;
}

const stampedFeeds = FOOTBALL_FEEDS.filter((feed) => feed.batchStamped);
const stampedFeedIds = stampedFeeds.map((feed) => feed.id);
const stampedIds = new Set(stampedFeedIds);

/** Bài trong cửa sổ không vào tin nào, kèm lý do. */
export interface DroppedArticle {
  url: string;
  outlet: string;
  title: string;
  reason: DropReason;
}

interface Stage {
  before: FootballArticle[];
  after: FootballArticle[];
  reasonOf: (article: FootballArticle) => DropReason;
}

function droppedAt({ before, after, reasonOf }: Stage): DroppedArticle[] {
  const keptUrls = after.map((article) => article.url);
  const kept = new Set(keptUrls);
  const missing = before.filter((article) => !kept.has(article.url));

  const describe = (article: FootballArticle): DroppedArticle => {
    const { url, outlet, title } = article;
    const reason = reasonOf(article);

    return { url, outlet, title, reason };
  };

  return missing.map(describe);
}

const articlesOf = (stories: FootballStory[]): FootballArticle[] => stories.flatMap((story) => story.articles);

async function collectStories({ feeds, window, edition, used, now, fetchImpl }: StoryRequest) {
  const articles = feeds.flatMap((feed) => feed.articles);
  const isStamped = (article: FootballArticle) => stampedIds.has(article.sourceId);
  const early = articles.filter((article) => article.publishedAt >= window.start && (isStamped(article) || teamPairOf(article.title) !== ""));
  const earlyPages = await loadArticlePages({ articles: early, fetchImpl });
  const fill = (article: FootballArticle) => withBody({ article, pages: earlyPages });
  const trusted = articles.filter((article) => !isStamped(article)).map(fill);
  const stamped = early.filter(isStamped);
  const dated = redated({ articles: stamped, pages: earlyPages, now });
  const merged = mergeFootballStories({ articles: [...trusted, ...dated], window, used });
  const selected = selectFootballStories({ stories: merged, edition });
  const candidates = selected.slice(0, MAX_STORIES + SPARE_STORIES).flatMap(leadArticles);
  const unread = candidates.filter((article) => !earlyPages.has(article.url));
  const bodyPages = await loadArticlePages({ articles: unread, fetchImpl });
  const pages = new Map([...earlyPages, ...bodyPages]);
  const filled = selected.map((story) => withStoryBodies({ story, pages }));
  const stories = arrangeFootballStories(selectFootballStories({ stories: filled, edition }));
  const requested = [...early, ...unread];
  const stats = pageStats({ requested, pages });
  const inWindow = (article: FootballArticle) => article.publishedAt >= window.start && article.publishedAt <= window.end;
  const offered = [...trusted.filter(inWindow), ...dated];
  const dropped = [
    ...droppedAt({ before: stamped, after: dated, reasonOf: () => DropReason.UNDATED }),
    ...droppedAt({ before: offered, after: articlesOf(merged), reasonOf: (article) => (inWindow(article) ? DropReason.TOLD : DropReason.REDATED) }),
    ...droppedAt({ before: articlesOf(merged), after: articlesOf(stories), reasonOf: () => DropReason.SENSITIVE }),
  ];
  for (const { reason, outlet, title } of dropped) {
    console.warn(`⚠ bỏ bài (${reason}) ${outlet}: ${title}`);
  }

  return { stories, pages: stats, dropped };
}

function scoreArticles({ feeds, stories }: { feeds: FeedReport[]; stories: FootballStory[] }): IdentifiedArticle[] {
  const selected = stories.flatMap((story) => story.articles);
  const selectedUrls = selected.map((article) => article.url);
  const taken = new Set(selectedUrls);
  const offered = feeds.flatMap((feed) => feed.articles);
  const rest = offered.filter((article) => !taken.has(article.url) && !stampedIds.has(article.sourceId));
  const identified = rest.flatMap((article) => buildStory([article]).articles);

  return [...selected, ...identified];
}

/** Một khung cần gom tin. */
export interface FootballNewsRequest {
  date: string;
  edition: FootballEdition;
  used: UsedStory[];
  lastEditionAt?: Date;
  reportedResults?: number[];
  reportedMatches?: string[];
  now?: Date;
  fetchImpl?: typeof fetch;
}

/** Tải song song mọi feed, FPL và trang bài rồi dựng hồ sơ; một nguồn hỏng không làm hỏng lượt. */
export async function collectFootballNews({ date, edition, used, lastEditionAt, reportedResults, reportedMatches, now = new Date(), fetchImpl = fetch }: FootballNewsRequest) {
  const window = footballNewsWindow({ date, edition, lastEditionAt });
  const loadingFeeds = FOOTBALL_FEEDS.map((feed) => loadFeed({ feed, now, fetchImpl }));
  const [feeds, { fixtures, fixturesError }] = await Promise.all([Promise.all(loadingFeeds), loadFixtures(fetchImpl)]);
  const { stories, pages, dropped } = await collectStories({ feeds, window, edition, used, now, fetchImpl });
  const confirmable = confirmFootballResults({ articles: scoreArticles({ feeds, stories }), window, fixtures });
  const confirmedResults = unreportedResults({ results: confirmable, reported: reportedMatches });
  const dossier = buildFootballDossier({ date, edition, window, stories, fixtures, now, reportedResults, confirmedResults });
  const results = footballResults({ fixtures, window, reported: reportedResults });
  const resultIds = results.map((result) => result.id);
  const usefulWords = footballUsefulWords(stories);
  const enough = hasEnoughFootballNews(stories);

  return { window, feeds, stories, pages, dropped, fixtures, fixturesError, resultIds, confirmedResults, dossier, usefulWords, enough };
}
