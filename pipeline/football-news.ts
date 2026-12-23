// https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html
import {
  FOOTBALL_FEEDS, FPL_BOOTSTRAP_URL, FPL_FIXTURES_URL, NEWS_MAX_BYTES, NEWS_MAX_REDIRECTS, NEWS_TIMEOUT_MS,
} from "@/lib/football/constants/news.constant";
import { buildFootballDossier, hasEnoughFootballNews } from "@/lib/football/dossier";
import type { FootballEdition } from "@/lib/football/enums/FootballEdition.enum";
import { FeedSkipReason } from "@/lib/football/enums/FeedSkipReason.enum";
import { isAllowedNewsUrl, parseFootballFeed, type NewsFeed, type ParsedFeed } from "@/lib/football/feed";
import { parsePremierLeagueFixtures, type PremierLeagueFixture } from "@/lib/football/fixtures";
import { footballNewsWindow, mergeFootballStories, type UsedStory } from "@/lib/football/stories";

/** Kết quả tải một feed; `error` khác null nghĩa là feed bị bỏ. */
export interface FeedReport extends ParsedFeed {
  id: string;
  error: string | null;
}

const REDIRECT_FIRST = 300;
const REDIRECT_END = 400;

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

function readCappedText(reply: Response): Promise<string> {
  let size = 0;
  const cap = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      size += chunk.byteLength;
      if (size > NEWS_MAX_BYTES) {
        throw new Error("Phản hồi quá lớn");
      }

      controller.enqueue(chunk);
    },
  });
  const capped = reply.body?.pipeThrough(cap);

  return new Response(capped).text();
}

function redirectTarget(reply: Response): string | null {
  const redirecting = reply.status >= REDIRECT_FIRST && reply.status < REDIRECT_END;

  return redirecting ? reply.headers.get("location") : null;
}

async function fetchAllowed({ url, fetchImpl }: { url: string; fetchImpl: typeof fetch }): Promise<Response> {
  if (!isAllowedNewsUrl(url)) {
    const host = URL.parse(url)?.hostname ?? "?";
    throw new Error(`Địa chỉ không được phép: ${host}`);
  }
  const signal = AbortSignal.timeout(NEWS_TIMEOUT_MS);

  return fetchImpl(url, { redirect: "manual", signal });
}

/** Tải chữ từ URL cho phép, tự đi từng bước chuyển hướng để kiểm mỗi đích. */
export async function fetchNewsText({ url, fetchImpl = fetch }: { url: string; fetchImpl?: typeof fetch }): Promise<string> {
  let target = url;
  for (let hop = 0; hop <= NEWS_MAX_REDIRECTS; hop += 1) {
    const reply = await fetchAllowed({ url: target, fetchImpl });
    const location = redirectTarget(reply);
    if (location === null) {
      if (!reply.ok) {
        throw new Error(`HTTP ${reply.status}`);
      }

      return readCappedText(reply);
    }
    target = new URL(location, target).href;
  }

  throw new Error("Quá nhiều lần chuyển hướng");
}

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
    const xml = await fetchNewsText({ url, fetchImpl });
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

/** Một khung cần gom tin. */
export interface FootballNewsRequest {
  date: string;
  edition: FootballEdition;
  used: UsedStory[];
  lastEditionAt?: Date;
  now?: Date;
  fetchImpl?: typeof fetch;
}

/** Tải song song mọi feed và FPL rồi dựng hồ sơ; một nguồn hỏng không làm hỏng lượt. */
export async function collectFootballNews({ date, edition, used, lastEditionAt, now = new Date(), fetchImpl = fetch }: FootballNewsRequest) {
  const window = footballNewsWindow({ date, edition, lastEditionAt });
  const loadingFeeds = FOOTBALL_FEEDS.map((feed) => loadFeed({ feed, now, fetchImpl }));
  const [feeds, { fixtures, fixturesError }] = await Promise.all([Promise.all(loadingFeeds), loadFixtures(fetchImpl)]);
  const articles = feeds.flatMap((feed) => feed.articles);
  const stories = mergeFootballStories({ articles, window, used });
  const dossier = buildFootballDossier({ date, edition, window, stories, fixtures, now });
  const enough = hasEnoughFootballNews(stories);

  return { window, feeds, stories, fixtures, fixturesError, dossier, enough };
}
