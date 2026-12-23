import { ALLOWED_NEWS_DOMAINS, FUTURE_TOLERANCE_MS, SUMMARY_MAX_CHARS } from "./constants/news.constant";
import { FeedSkipReason } from "./enums/FeedSkipReason.enum";
import type { NewsLang } from "./enums/NewsLang.enum";
import { RssTag } from "./enums/RssTag.enum";
import { parseFeedDate } from "./feed-date";
import { isFootballNews } from "./feed-filter";
import { cleanFeedText, decodeEntities } from "./feed-text";
import type { NewsFeed } from "./interfaces/news-feed.interface";

export { parseFeedDate } from "./feed-date";
export { cleanFeedText } from "./feed-text";
export type { NewsFeed } from "./interfaces/news-feed.interface";

/** Một bài bóng đá đọc được từ feed, chữ đã làm sạch. */
export interface FootballArticle {
  sourceId: string;
  outlet: string;
  lang: NewsLang;
  title: string;
  summary: string;
  url: string;
  publishedAt: Date;
  /** Thân bài lấy từ trang; thiếu thì hồ sơ dùng tóm tắt. */
  body?: string;
}

/** Bài bị bỏ và lý do. */
export interface SkippedArticle {
  title: string;
  reason: FeedSkipReason;
}

/** Kết quả đọc một feed. */
export interface ParsedFeed {
  articles: FootballArticle[];
  skipped: SkippedArticle[];
}

const CDATA_OPEN = "<![CDATA[";
const CDATA_CLOSE = "]]>";

/** Chỉ https, không kèm tài khoản hay cổng lạ, thuộc tên miền cho phép (nên mọi IP đều bị chặn). */
export function isAllowedNewsUrl(url: string): boolean {
  const parsed = URL.parse(url);
  if (parsed?.protocol !== "https:") {
    return false;
  }

  const plain = parsed.username === "" && parsed.password === "" && parsed.port === "";
  const host = parsed.hostname.toLowerCase();

  return plain && ALLOWED_NEWS_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

const escapeXml = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

function escapeCdata(part: string): string {
  const end = part.indexOf(CDATA_CLOSE);
  if (end === -1) {
    return escapeXml(part);
  }

  const body = part.slice(0, end);
  const rest = part.slice(end + CDATA_CLOSE.length);
  const escaped = escapeXml(body);

  return `${escaped}${rest}`;
}

function flattenCdata(xml: string): string {
  const [head, ...sections] = xml.split(CDATA_OPEN);
  const escaped = sections.map(escapeCdata);

  return [head, ...escaped].join("");
}

function itemBlocks(xml: string): string[] {
  const closed = xml.split("</item>").slice(0, -1);
  const starts = closed.map((chunk) => ({ chunk, start: chunk.search(/<item[\s>]/) }));
  const opened = starts.filter(({ start }) => start >= 0);

  return opened.map(({ chunk, start }) => chunk.slice(start));
}

function rawField({ item, tag }: { item: string; tag: RssTag }): string {
  const start = item.search(new RegExp(String.raw`<${tag}[\s>]`));
  const contentStart = item.indexOf(">", start) + 1;
  const end = item.indexOf(`</${tag}>`, contentStart);
  const bounded = contentStart > 0 && end >= 0;
  if (start < 0 || !bounded) {
    return "";
  }

  return item.slice(contentStart, end);
}

function xmlField(field: { item: string; tag: RssTag }): string {
  const raw = rawField(field);
  const decoded = decodeEntities(raw);

  return decoded.trim();
}

function readSummary(item: string): string {
  const description = xmlField({ item, tag: RssTag.DESCRIPTION });
  const text = cleanFeedText(description).replace(/^\(Dân trí\)\s*-\s*/, "").replace(/\s*Continue reading\.{3}$/, "");

  return text.slice(0, SUMMARY_MAX_CHARS);
}

interface ItemContext {
  item: string;
  feed: NewsFeed;
  now: Date;
}

function readPublication({ item, now }: ItemContext): { url: string; publishedAt: Date } | FeedSkipReason {
  const url = xmlField({ item, tag: RssTag.LINK });
  if (!isAllowedNewsUrl(url)) {
    return FeedSkipReason.BAD_LINK;
  }

  const dateText = xmlField({ item, tag: RssTag.PUB_DATE });
  const publishedAt = parseFeedDate(dateText);
  if (!publishedAt) {
    return FeedSkipReason.BAD_DATE;
  }

  const inFuture = publishedAt.getTime() > now.getTime() + FUTURE_TOLERANCE_MS;

  return inFuture ? FeedSkipReason.FUTURE_DATE : { url, publishedAt };
}

function readItem(context: ItemContext): FootballArticle | SkippedArticle {
  const { item, feed } = context;
  const rawTitle = xmlField({ item, tag: RssTag.TITLE });
  const title = cleanFeedText(rawTitle);
  const publication = readPublication(context);
  if (typeof publication === "string") {
    return { title, reason: publication };
  }

  const summary = readSummary(item);
  const { footballOnly, id: sourceId, outlet, lang } = feed;
  const relevant = title !== "" && isFootballNews({ title, summary, footballOnly });
  if (!relevant) {
    return { title, reason: FeedSkipReason.NOT_FOOTBALL };
  }

  return { sourceId, outlet, lang, title, summary, ...publication };
}

/** Đọc một feed RSS; phản hồi không phải RSS thì ném lỗi để bên gọi bỏ cả feed. */
export function parseFootballFeed({ xml, feed, now }: { xml: string; feed: NewsFeed; now: Date }): ParsedFeed {
  if (!/<rss[\s>]/i.test(xml)) {
    throw new Error("Phản hồi không phải RSS");
  }

  const flattened = flattenCdata(xml);
  const items = itemBlocks(flattened);
  const results = items.map((item) => readItem({ item, feed, now }));
  const articles = results.filter((result) => "url" in result);
  const skipped = results.filter((result) => "reason" in result);

  return { articles, skipped };
}
