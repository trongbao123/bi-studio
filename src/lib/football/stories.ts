import { MS_PER_HOUR } from "../video-highlights";
import { COMEDY_WINDOW_HOURS, NEWS_WINDOW_HOURS, NEWS_WINDOW_MAX_HOURS } from "./constants/news.constant";
import { RUMOUR_WORDS } from "./constants/news-keywords.constant";
import { COMPLETION_WORDS } from "./constants/news-matching.constant";
import { FootballEdition } from "./enums/FootballEdition.enum";
import type { FootballTopic } from "./enums/FootballTopic.enum";
import { NewsLang } from "./enums/NewsLang.enum";
import type { FootballArticle } from "./feed";
import { wordPattern } from "./feed-text";
import { rankFootballStories } from "./stories-rank";
import { isNearDuplicate, isRelatedStory, isSameEvent, titleSignature, type TitleSignature } from "./stories-signature";

const COMPLETION = wordPattern(COMPLETION_WORDS);
const RUMOUR = wordPattern(RUMOUR_WORDS);
const SLOT_CLOCK: Readonly<Record<FootballEdition, string>> = {
  [FootballEdition.MORNING]: "08:00",
  [FootballEdition.EVENING]: "20:00",
  [FootballEdition.COMEDY]: "20:00",
};

/** Khoảng thời gian lấy tin, tính cả hai mép. */
export interface NewsWindow {
  start: Date;
  end: Date;
}

/** Một sự kiện, gộp từ một hay nhiều bài. */
export interface FootballStory {
  title: string;
  lang: NewsLang;
  articles: FootballArticle[];
  outlets: string[];
  publishedAt: Date;
  topics: FootballTopic[];
  official: boolean;
  update: boolean;
}

/** Dấu vết của tin đã đưa ở bản trước, lưu được dạng JSON. */
export interface UsedStory {
  titles: string[];
  urls: string[];
  official: boolean;
  publishedAt: string;
}

interface WindowRequest {
  date: string;
  edition: FootballEdition;
  lastEditionAt?: Date;
}

function slotTime({ date, edition }: WindowRequest): Date {
  const end = new Date(`${date}T${SLOT_CLOCK[edition]}:00+07:00`);
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(end.getTime());
  if (!valid) {
    throw new Error(`Ngày phải dạng YYYY-MM-DD: ${date}`);
  }

  return end;
}

/**
 * Cửa sổ tin của một khung: 14 giờ trước mốc; bản trước cũ hơn thì nối từ đó, tối đa 26 giờ.
 *
 * @remarks `date` là ngày giờ VN dạng `YYYY-MM-DD`; `lastEditionAt` là mốc khung của bản gần nhất đã làm.
 */
export function footballNewsWindow(request: WindowRequest): NewsWindow {
  const { edition, lastEditionAt } = request;
  const end = slotTime(request);
  const hoursBefore = (hours: number) => {
    const instant = end.getTime() - hours * MS_PER_HOUR;

    return new Date(instant);
  };
  if (edition === FootballEdition.COMEDY) {
    const comedyStart = hoursBefore(COMEDY_WINDOW_HOURS);

    return { start: comedyStart, end };
  }

  const usual = hoursBefore(NEWS_WINDOW_HOURS);
  if (!lastEditionAt || lastEditionAt >= usual) {
    return { start: usual, end };
  }

  const earliest = hoursBefore(NEWS_WINDOW_MAX_HOURS);
  const start = lastEditionAt > earliest ? lastEditionAt : earliest;

  return { start, end };
}

const isOfficialTitle = (title: string) => COMPLETION.test(title) && !RUMOUR.test(title);

interface Cluster {
  seed: TitleSignature;
  articles: FootballArticle[];
}

function clusterArticles(articles: FootballArticle[]): Cluster[] {
  const clusters: Cluster[] = [];
  for (const article of articles) {
    const signature = titleSignature(article.title);
    const home = clusters.find((cluster) => isSameEvent({ first: cluster.seed, second: signature }));
    if (home) {
      home.articles.push(article);
    } else {
      clusters.push({ seed: signature, articles: [article] });
    }
  }

  return clusters;
}

const vietnameseFirst = (article: FootballArticle) => (article.lang === NewsLang.VI ? 0 : 1);

function toStory({ articles }: Cluster): FootballStory {
  const ordered = articles.toSorted((left, right) => vietnameseFirst(left) - vietnameseFirst(right));
  const [{ title, lang }] = ordered;
  const outletNames = ordered.map((article) => article.outlet);
  const uniqueOutlets = new Set(outletNames);
  const outlets = [...uniqueOutlets];
  const times = ordered.map((article) => article.publishedAt.getTime());
  const latest = Math.max(...times);
  const publishedAt = new Date(latest);
  const topicLists = ordered.map((article) => titleSignature(article.title).topics);
  const uniqueTopics = new Set(topicLists.flat());
  const topics = [...uniqueTopics];
  const official = ordered.some((article) => isOfficialTitle(article.title));

  return { title, lang, articles: ordered, outlets, publishedAt, topics, official, update: false };
}

interface UsedSignatures {
  urls: Set<string>;
  entries: { signatures: TitleSignature[]; publishedAt: number }[];
}

function usedSignatures(used: UsedStory[]): UsedSignatures {
  const usedUrls = used.flatMap((entry) => entry.urls);
  const urls = new Set(usedUrls);
  const entries = used.map((entry) => ({ signatures: entry.titles.map(titleSignature), publishedAt: Date.parse(entry.publishedAt) }));

  return { urls, entries };
}

function alreadyTold({ article, told }: { article: FootballArticle; told: UsedSignatures }): boolean {
  const signature = titleSignature(article.title);
  const repeated = told.entries.some((entry) => entry.signatures.some((earlier) => isNearDuplicate({ first: earlier, second: signature })));

  return told.urls.has(article.url) || repeated;
}

function markUpdate({ story, told }: { story: FootballStory; told: UsedSignatures }): FootballStory {
  const current = story.articles.map((article) => titleSignature(article.title));
  const later = told.entries.filter((entry) => story.publishedAt.getTime() > entry.publishedAt);
  const update = later.some((entry) => entry.signatures.some((first) => current.some((second) => isRelatedStory({ first, second }))));

  return update ? { ...story, update } : story;
}

interface MergeOptions {
  articles: FootballArticle[];
  window: NewsWindow;
  used: UsedStory[];
}

/** Gộp bài trong cửa sổ thành tin, bỏ bài đã đưa, đánh dấu diễn biến mới, xếp cho khán giả Việt. */
export function mergeFootballStories({ articles, window, used }: MergeOptions): FootballStory[] {
  const told = usedSignatures(used);
  const inWindow = articles.filter((article) => article.publishedAt >= window.start && article.publishedAt <= window.end);
  const urlEntries = inWindow.map((article) => [article.url, article] as const);
  const byUrl = new Map(urlEntries);
  const unique = [...byUrl.values()];
  const fresh = unique.filter((article) => !alreadyTold({ article, told }));
  const oldestFirst = fresh.toSorted((left, right) => left.publishedAt.getTime() - right.publishedAt.getTime() || left.url.localeCompare(right.url));
  const stories = clusterArticles(oldestFirst).map(toStory);
  const marked = stories.map((story) => markUpdate({ story, told }));

  return rankFootballStories(marked);
}

/** Dấu vết cần lưu để bản sau không đưa lại tin này. */
export function toUsedStory({ articles, official, publishedAt }: FootballStory): UsedStory {
  const titles = articles.map((article) => article.title);
  const urls = articles.map((article) => article.url);
  const latest = publishedAt.toISOString();

  return { titles, urls, official, publishedAt: latest };
}
