import { companionUploads } from "./companion-schedule";
import { eq, inArray, isNotNull, lte, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, chapters, series, videos, type VideoMeta } from "@/db/schema";
import { chunk } from "./batch";
import type { ChannelStat, LiveStats, YtStat, YtStatsMap } from "./live/types";
import { accessToken, channelOfYoutubeId, getYoutubeAuth, MAIN_CHANNEL, YoutubeAuthError } from "./youtube";
import { bestThumb, youtubeIdFromUrl, youtubePatch, type YtInfo } from "./youtube-sync";

/** Snapshot để trang mở lần đầu có số ngay (không cần migration — dùng bảng app_settings). */
export const STATS_KEY = "yt_stats";
export const CHANNEL_STATS_KEY = "yt_channel_stats";
/** Mốc lần đồng bộ YouTube → DB gần nhất có thay đổi (vòng 60 giây hoặc webhook, khác instance) — SSE đọc để trang tự làm mới. */
export const META_SYNC_KEY = "yt_meta_sync";

const API = "https://www.googleapis.com/youtube/v3";
/** Số liệu cũ hơn mức này mới gọi lại; cũng là thời gian nhớ trong bộ nhớ. */
const STATS_TTL_MS = 60_000;
/** Tổng view kênh đổi chậm — 5 phút/lần là đủ, đỡ tốn quota. */
const CHANNEL_TTL_MS = 5 * 60_000;
/** videos.list nhận tối đa 50 id/lượt (1 quota unit/lượt). */
const BATCH = 50;
/** Số video mới nhất (có id YouTube) được làm mới định kỳ. */
export const RECENT_PUBLISHED_EPISODES_PER_CHANNEL = 50;
/** Lệch nhẹ giữa các nhịp 60s của SSE để không bỏ lỡ vì vài trăm ms. */
const TTL_SLACK_MS = 5_000;
const TOKEN_TTL_MS = 45 * 60_000;

const emptyStats = (): LiveStats => ({ videos: {}, channel: null });

let mem: { stats: LiveStats; at: number } | null = null;
let inflight: Promise<LiveStats> | null = null;
/** Hết quota / lỗi liên tục thì nghỉ gọi đến mốc này (ms epoch), vẫn trả số cũ. */
let blockedUntil = 0;
/** Access token nhớ theo refresh token (mỗi kênh một cái). */
const tokens = new Map<string, { value: string; at: number }>();

/** Đọc snapshot đã lưu (1 truy vấn). Lỗi DB → rỗng, UI chỉ ẩn số. */
export async function readStatsSnapshot(): Promise<LiveStats> {
  try {
    const rows = await db().select().from(appSettings).where(inArray(appSettings.key, [STATS_KEY, CHANNEL_STATS_KEY, META_SYNC_KEY]));
    const get = (k: string) => rows.find((r) => r.key === k)?.value;
    return {
      videos: (get(STATS_KEY) as YtStatsMap | undefined) ?? {},
      channel: (get(CHANNEL_STATS_KEY) as ChannelStat | undefined) ?? null,
      metaAt: (get(META_SYNC_KEY) as { at?: number } | undefined)?.at ?? null,
    };
  } catch {
    return emptyStats();
  }
}

async function saveSnapshot(key: string, value: unknown) {
  await db()
    .insert(appSettings)
    .values({ key, value })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
}

/** Select only publication evidence for the current long export and YouTube parent. */
export const currentPublicationMeta = sql<VideoMeta | null>`case when
  ${videos.meta}->'companionShort'->>'sourceAssetId' = ${videos.assets}->>'long.mp4'
  and ${videos.meta}->'companionShort'->>'youtubeId' = ${videos.youtubeVideoId}
  then jsonb_build_object('companionShort', ${videos.meta}->'companionShort') end`.as("publication_meta");

/** A legacy Short on a row with a superseded batch belongs to that older release. */
export const currentLegacyShort = sql<string | null>`case when ${videos.meta}->'companionShort' is null or (
  ${videos.meta}->'companionShort'->>'sourceAssetId' = ${videos.assets}->>'long.mp4'
  and ${videos.meta}->'companionShort'->>'youtubeId' = ${videos.youtubeVideoId})
  then ${videos.youtubeShortId} end`.as("publication_short");

/** Id YouTube (video dài + Short) của các video mới nhất, kèm kênh. Video đăng tay chỉ có youtubeUrl thì lấy id từ link. */
async function recentYoutubeIds(): Promise<{ id: string; ch: string }[]> {
  const ranked = db()
    .select({ meta: currentPublicationMeta, long: videos.youtubeVideoId, short: currentLegacyShort, url: videos.youtubeUrl, ch: series.channel,
      position: sql<number>`row_number() over (partition by ${series.channel} order by ${videos.id} desc)`.as("publication_position"),
    })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(or(isNotNull(videos.youtubeVideoId), isNotNull(videos.youtubeShortId), isNotNull(videos.youtubeUrl)))
    .as("ranked_publications");
  const rows = await db().select().from(ranked).where(lte(ranked.position, RECENT_PUBLISHED_EPISODES_PER_CHANNEL));
  return rows.flatMap((r) => [r.long ?? youtubeIdFromUrl(r.url), ...companionUploads(r.meta, r.short).map(clip => clip.id)].filter((x): x is string => Boolean(x)).map((id) => ({ id, ch: r.ch })));
}

async function bearer(refreshToken: string): Promise<string> {
  const t = tokens.get(refreshToken);
  if (t && Date.now() - t.at < TOKEN_TTL_MS) return t.value;
  const value = await accessToken(refreshToken);
  tokens.set(refreshToken, { value, at: Date.now() });
  return value;
}

/** Gom id theo kênh — video riêng tư / lên lịch chỉ token của chính kênh mới đọc được. */
function byChannel(list: { id: string; ch: string }[]) {
  const m = new Map<string, string[]>();
  for (const x of list) m.set(x.ch, [...(m.get(x.ch) ?? []), x.id]);
  return m;
}

type ApiError = { error?: { code?: number; errors?: { reason?: string }[] } };

/** Lỗi API → đặt thời gian nghỉ phù hợp (hết quota nghỉ lâu, lỗi khác nghỉ ngắn). */
function backOff(status: number, body: ApiError) {
  const reason = body.error?.errors?.[0]?.reason ?? "";
  if (status === 401) tokens.clear();
  const wait = reason === "quotaExceeded" || reason === "rateLimitExceeded" ? 30 * 60_000 : 2 * 60_000;
  blockedUntil = Date.now() + wait;
}

async function callApi<T>(path: string, auth: string): Promise<T | null> {
  const res = await fetch(`${API}/${path}`, { headers: { Authorization: `Bearer ${auth}` }, cache: "no-store" });
  const body = (await res.json().catch(() => ({}))) as T & ApiError;
  if (!res.ok) {
    backOff(res.status, body);
    return null;
  }
  return body;
}

type VideoItem = {
  id: string;
  etag?: string;
  statistics?: { viewCount?: string; likeCount?: string; commentCount?: string };
  snippet?: { title?: string; description?: string; tags?: string[]; publishedAt?: string; thumbnails?: Parameters<typeof bestThumb>[0] };
  status?: { privacyStatus?: string; publishAt?: string };
};

const num = (s: string | undefined) => {
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
};

/**
 * Số liệu + snippet (tiêu đề/mô tả/tag/thumbnail) + status (public/riêng tư, giờ hẹn) trong CÙNG lượt gọi —
 * thêm part không tốn thêm quota (vẫn 1 unit/50 video).
 */
async function fetchVideoStats(ids: string[], auth: string): Promise<{ stats: YtStatsMap; infos: Record<string, YtInfo> }> {
  const stats: YtStatsMap = {};
  const infos: Record<string, YtInfo> = {};
  for (const batch of chunk(ids, BATCH)) {
    const body = await callApi<{ items?: VideoItem[] }>(`videos?part=statistics,snippet,status&maxResults=${BATCH}&id=${batch.join(",")}`, auth);
    if (!body) break;
    const at = Date.now();
    for (const it of body.items ?? []) {
      const s = it.statistics ?? {};
      stats[it.id] = { views: num(s.viewCount), likes: num(s.likeCount), comments: num(s.commentCount), at } satisfies YtStat;
      const sn = it.snippet;
      if (sn?.title == null) continue;
      infos[it.id] = {
        snippet: { title: sn.title, description: sn.description ?? "", tags: sn.tags ?? [] },
        thumb: bestThumb(sn.thumbnails, it.etag),
        privacy: it.status?.privacyStatus ?? null,
        scheduledAt: it.status?.publishAt ?? null,
        publishedAt: sn.publishedAt ?? null,
      };
    }
  }
  return { stats, infos };
}

/**
 * Ghi bản trên YouTube về DB: người dùng sửa tiêu đề/mô tả/tag trong Studio hay vidIQ thì app thấy bản mới
 * (màn flow, điểm SEO, Magic fill dựa trên bản đó — không ghi đè mất bản đã sửa tay). Trả số video đã cập nhật.
 */
async function syncSnippets(infos: Record<string, YtInfo>): Promise<number> {
  const ids = Object.keys(infos);
  if (!ids.length) return 0;
  const rows = await db()
    .select({ id: videos.id, meta: videos.meta, publishAt: videos.publishAt, long: videos.youtubeVideoId, short: videos.youtubeShortId, url: videos.youtubeUrl })
    .from(videos)
    .where(or(inArray(videos.youtubeVideoId, ids), inArray(videos.youtubeShortId, ids), isNotNull(videos.youtubeUrl)));
  let changed = 0;
  for (const r of rows) {
    if (!r.meta) continue;
    const longId = r.long ?? youtubeIdFromUrl(r.url);
    const long = longId && infos[longId] ? { id: longId, info: infos[longId] } : null;
    const patch = youtubePatch({ meta: r.meta, publishAt: r.publishAt, youtubeVideoId: r.long }, long, r.short ? (infos[r.short] ?? null) : null);
    if (!patch) continue;
    // Tiêu đề bị đổi tay trên YouTube (Studio / vidIQ extension) → chấm lại bằng vidIQ để web hiện đúng điểm thật thay vì "—".
    const nm = patch.meta;
    if (nm && nm.title !== r.meta.title) {
      const score = await rescoreTitle(nm.title);
      if (score != null) {
        const options = [{ title: nm.title, score }, ...(nm.seo?.titleOptions ?? []).filter((x) => x.title !== nm.title)];
        patch.meta = { ...nm, seo: { ...nm.seo, titleScore: score, titleOptions: options } };
      }
    }
    await db().update(videos).set({ ...patch, updatedAt: new Date() }).where(eq(videos.id, r.id));
    changed++;
  }
  if (changed) await saveSnapshot(META_SYNC_KEY, { at: Date.now() });
  return changed;
}

/** Điểm vidIQ cho 1 tiêu đề (~5 credit). Không có key / lỗi → null. */
async function rescoreTitle(title: string): Promise<number | null> {
  try {
    const { loadSecrets } = await import("@/lib/secrets");
    await loadSecrets();
    if (!process.env.VIDIQ_API_KEY) return null;
    const { scoreTitles, closeVidiq } = await import("../../pipeline/vidiq");
    const [score] = (await scoreTitles([title])) ?? [null];
    await closeVidiq().catch(() => {});
    return score ?? null;
  } catch {
    return null;
  }
}

/** Kéo ngay bản trên YouTube của các id này về DB (vd trước Magic fill). Lỗi / chưa kết nối → bỏ qua. */
export async function syncFromYoutube(ids: string[]): Promise<number> {
  const list = ids.filter(Boolean);
  if (!list.length) return 0;
  try {
    const tagged = await Promise.all(list.map(async (id) => ({ id, ch: await channelOfYoutubeId(id) })));
    const infos: Record<string, YtInfo> = {};
    for (const [ch, ids] of byChannel(tagged)) {
      const yt = await getYoutubeAuth(ch);
      if (!yt) continue;
      Object.assign(infos, (await fetchVideoStats(ids, await bearer(yt.refreshToken))).infos);
    }
    return await syncSnippets(infos);
  } catch (e) {
    console.warn("Không đồng bộ được tiêu đề/mô tả từ YouTube:", e instanceof Error ? e.message : e);
    return 0;
  }
}

/** Số sub hiện tại của 1 kênh (null nếu kênh ẩn số sub hoặc chưa kết nối). Gọi 1 lần/ngày trong cron mốc kiếm tiền. */
export async function channelSubscribers(channel: string): Promise<number | null> {
  const yt = await getYoutubeAuth(channel);
  if (!yt) return null;
  return (await fetchChannelStat(await bearer(yt.refreshToken)))?.subscribers ?? null;
}

async function fetchChannelStat(auth: string): Promise<ChannelStat | null> {
  const body = await callApi<{ items?: { statistics?: { viewCount?: string; subscriberCount?: string; videoCount?: string; hiddenSubscriberCount?: boolean } }[] }>("channels?part=statistics&mine=true", auth);
  const s = body?.items?.[0]?.statistics;
  if (!s) return null;
  return { views: num(s.viewCount), subscribers: s.hiddenSubscriberCount ? null : num(s.subscriberCount), videos: num(s.videoCount), at: Date.now() };
}

async function refresh(extraIds: string[]): Promise<LiveStats> {
  const snap = await readStatsSnapshot();
  const now = Date.now();
  const recent = await recentYoutubeIds();
  const known = new Set(recent.map((x) => x.id));
  const extra = await Promise.all(extraIds.filter((id) => !known.has(id)).map(async (id) => ({ id, ch: await channelOfYoutubeId(id) })));
  const wanted = [...recent, ...extra].filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i);
  const stale = wanted.filter((x) => !snap.videos[x.id] || now - snap.videos[x.id].at >= STATS_TTL_MS - TTL_SLACK_MS);
  const channelStale = !snap.channel || now - snap.channel.at >= CHANNEL_TTL_MS;
  if ((!stale.length && !channelStale) || now < blockedUntil) return snap;

  // Token từng kênh; kênh gốc lo luôn số liệu kênh ở thanh trên cùng.
  const auths = new Map<string, string>();
  for (const ch of new Set([MAIN_CHANNEL, ...stale.map((x) => x.ch)])) {
    try {
      const yt = await getYoutubeAuth(ch);
      if (yt) auths.set(ch, await bearer(yt.refreshToken));
    } catch (e) {
      // Token bị thu hồi: nghỉ lâu hơn, người dùng phải kết nối lại. Lỗi khác (mạng): nghỉ ngắn.
      if (ch === MAIN_CHANNEL) {
        blockedUntil = now + (e instanceof YoutubeAuthError ? 10 * 60_000 : 60_000);
        return snap;
      }
    }
  }
  if (!auths.size) return snap;

  const result: LiveStats = { videos: { ...snap.videos }, channel: snap.channel, metaAt: snap.metaAt };
  try {
    if (stale.length) {
      const fresh: YtStatsMap = {};
      const infos: Record<string, YtInfo> = {};
      for (const [ch, ids] of byChannel(stale)) {
        const auth = auths.get(ch);
        if (!auth) continue;
        const got = await fetchVideoStats(ids, auth);
        Object.assign(fresh, got.stats);
        Object.assign(infos, got.infos);
      }
      if (Object.keys(fresh).length) {
        Object.assign(result.videos, fresh);
        await saveSnapshot(STATS_KEY, result.videos);
      }
      const changed = await syncSnippets(infos).catch((e) => {
        console.warn("Không đồng bộ được tiêu đề/mô tả từ YouTube:", e instanceof Error ? e.message : e);
        return 0;
      });
      if (changed) result.metaAt = Date.now();
    }
    const mainAuth = auths.get(MAIN_CHANNEL);
    if (mainAuth && channelStale && Date.now() >= blockedUntil) {
      const channel = await fetchChannelStat(mainAuth);
      if (channel) {
        result.channel = channel;
        await saveSnapshot(CHANNEL_STATS_KEY, channel);
      }
    }
  } catch (e) {
    blockedUntil = Date.now() + 60_000;
    console.warn("Không lấy được số liệu YouTube:", e instanceof Error ? e.message : e);
  }
  return result;
}

/**
 * Số liệu YouTube mới nhất: nhớ 60 giây trong bộ nhớ, gộp các lượt gọi đồng thời, và chỉ gọi API cho id đã cũ hơn 60 giây
 * (snapshot trong DB chung giữa các instance nên nhiều tab/instance không nhân quota). Lỗi → trả số cũ, không ném.
 */
export async function loadLiveStats(extraIds: string[] = []): Promise<LiveStats> {
  if (mem && Date.now() - mem.at < STATS_TTL_MS && extraIds.every((id) => mem!.stats.videos[id])) return mem.stats;
  inflight ??= refresh(extraIds)
    .then((stats) => {
      mem = { stats, at: Date.now() };
      return stats;
    })
    .catch(() => mem?.stats ?? emptyStats())
    .finally(() => {
      inflight = null;
    });
  return inflight;
}
