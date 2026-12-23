import { createHash } from "node:crypto";
import { MS_PER_HOUR } from "../video-highlights";
import { COMEDY_WINDOW_HOURS, NEWS_WINDOW_HOURS, NEWS_WINDOW_MAX_HOURS } from "./constants/news.constant";
import { FootballEdition } from "./enums/FootballEdition.enum";
import { NewsLang } from "./enums/NewsLang.enum";
import type { FootballArticle } from "./feed";
import { adjacentDays, matchKeyOf, type MatchKey } from "./match-day";
import { rankFootballStories } from "./stories-rank";
import { isNearDuplicate, isOtherFixture, isRelatedStory, isSameEvent, titleSignature, type TitleSignature } from "./stories-signature";

const SLOT_CLOCK: Readonly<Record<FootballEdition, string>> = {
  [FootballEdition.MORNING]: "06:00",
  [FootballEdition.EVENING]: "18:00",
  [FootballEdition.COMEDY]: "18:00",
};
const ID_LENGTH = 8;

/** Khoảng thời gian lấy tin, tính cả hai mép. */
export interface NewsWindow {
  start: Date;
  end: Date;
}

/** Bài kèm mã để lượt biên tập dẫn lại. */
export interface IdentifiedArticle extends FootballArticle {
  id: string;
}

/** Tin bản trước có thể trùng chủ thể. */
export interface EarlierStory {
  id?: string;
  title: string;
}

/** Một tin gồm một hay nhiều bài, mới nhất đứng đầu. */
export interface FootballStory {
  id: string;
  title: string;
  lang: NewsLang;
  articles: IdentifiedArticle[];
  outlets: string[];
  publishedAt: Date;
  earlier?: EarlierStory;
}

/** Dấu vết của tin đã đưa ở bản trước, lưu được dạng JSON. */
export interface UsedStory {
  id?: string;
  titles: string[];
  urls: string[];
  publishedAt: string;
  /** Không còn được đọc, luôn ghi `false`; giữ để nơi đang lưu kiểu này không vỡ. */
  official: boolean;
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

function stableId({ prefix, url }: { prefix: string; url: string }): string {
  const digest = createHash("sha1").update(url).digest("hex");

  const short = digest.slice(0, ID_LENGTH);

  return prefix.concat(short);
}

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

/** Dựng một tin từ các bài: mới nhất trước, tít theo bài mới nhất, mã không đổi theo thứ tự đầu vào. */
export function buildStory(articles: FootballArticle[]): FootballStory {
  const newest = articles.toSorted((left, right) => right.publishedAt.getTime() - left.publishedAt.getTime() || vietnameseFirst(left) - vietnameseFirst(right));
  const identified = newest.map((article) => ({ ...article, id: stableId({ prefix: "b", url: article.url }) }));
  const [{ title, lang, publishedAt }] = identified;
  const outletNames = identified.map((article) => article.outlet);
  const uniqueOutlets = new Set(outletNames);
  const outlets = [...uniqueOutlets];
  const urls = identified.map((article) => article.url);
  const [firstUrl] = urls.toSorted((left, right) => left.localeCompare(right));
  const id = stableId({ prefix: "t", url: firstUrl });

  return { id, title, lang, articles: identified, outlets, publishedAt };
}

interface MatchStory {
  story: FootballStory;
  key: MatchKey | null;
  seed: TitleSignature;
}

function sameFixture({ home, next }: { home: MatchStory; next: MatchStory }): boolean {
  const { key: known } = home;
  const { key: added } = next;
  if (!known || !added) {
    return false;
  }
  if (known.pair !== added.pair) {
    return false;
  }

  const close = adjacentDays({ first: known.day, second: added.day });

  return close && !isOtherFixture({ first: home.seed, second: next.seed });
}

function joinStories({ first, second }: { first: FootballStory; second: FootballStory }): FootballStory {
  const story = buildStory([...first.articles, ...second.articles]);
  const earlier = first.earlier ?? second.earlier;

  return earlier ? { ...story, earlier } : story;
}

function joinMatchStories(stories: FootballStory[]): FootballStory[] {
  const joined: MatchStory[] = [];
  for (const story of stories) {
    const keys = story.articles.map(matchKeyOf);
    const key = keys.find((found) => found !== null) ?? null;
    const next = { story, key, seed: titleSignature(story.title) };
    const home = joined.find((entry) => sameFixture({ home: entry, next }));
    if (home) {
      home.story = joinStories({ first: home.story, second: story });
    } else {
      joined.push(next);
    }
  }

  return joined.map((entry) => entry.story);
}

/** Gộp các bài tường thuật cùng trận rồi xếp hạng; không bỏ bài nào. Gọi lại được sau khi có thân bài. */
export function arrangeFootballStories(stories: FootballStory[]): FootballStory[] {
  const joined = joinMatchStories(stories);

  return rankFootballStories(joined);
}

interface ToldStory {
  entry: UsedStory;
  signatures: TitleSignature[];
}

function alreadyTold({ article, told }: { article: FootballArticle; told: ToldStory[] }): boolean {
  const signature = titleSignature(article.title);

  return told.some(({ entry, signatures }) => entry.urls.includes(article.url) || signatures.some((earlier) => isNearDuplicate({ first: earlier, second: signature })));
}

function withEarlier({ story, told }: { story: FootballStory; told: ToldStory[] }): FootballStory {
  const current = story.articles.map((article) => titleSignature(article.title));
  const match = told.find(({ signatures }) => signatures.some((first) => current.some((second) => isRelatedStory({ first, second }))));
  if (!match) {
    return story;
  }

  const { id, titles } = match.entry;
  const [title] = titles;

  return { ...story, earlier: { id, title } };
}

interface MergeOptions {
  articles: FootballArticle[];
  window: NewsWindow;
  used: UsedStory[];
}

/** Gộp bài trong cửa sổ thành tin, bỏ bài đã đưa, gợi ý tin có thể trùng bản trước, xếp cho khán giả Việt. */
export function mergeFootballStories({ articles, window, used }: MergeOptions): FootballStory[] {
  const told = used.map((entry) => ({ entry, signatures: entry.titles.map(titleSignature) }));
  const inWindow = articles.filter((article) => article.publishedAt >= window.start && article.publishedAt <= window.end);
  const urlEntries = inWindow.map((article) => [article.url, article] as const);
  const byUrl = new Map(urlEntries);
  const unique = [...byUrl.values()];
  const fresh = unique.filter((article) => !alreadyTold({ article, told }));
  const oldestFirst = fresh.toSorted((left, right) => left.publishedAt.getTime() - right.publishedAt.getTime() || left.url.localeCompare(right.url));
  const stories = clusterArticles(oldestFirst).map((cluster) => buildStory(cluster.articles));
  const hinted = stories.map((story) => withEarlier({ story, told }));

  return arrangeFootballStories(hinted);
}

/** Dấu vết cần lưu để bản sau không đưa lại tin này. */
export function toUsedStory({ id, articles, publishedAt }: FootballStory): UsedStory {
  const titles = articles.map((article) => article.title);
  const urls = articles.map((article) => article.url);
  const latest = publishedAt.toISOString();

  return { id, titles, urls, publishedAt: latest, official: false };
}
