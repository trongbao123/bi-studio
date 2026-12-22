import { combinedHealth, channelHealth } from "@/lib/channel-health";
import { channelName } from "@/lib/channel-filter";
import { channelPublishFacts, publishedCountBetween, recentLongVideos } from "@/lib/home-queries";
import { RECENT_VIDEO_LIMIT, MS_PER_DAY } from "@/lib/home/constants/home.constant";
import { buildChannelCard, type ChannelCardModel, type ChannelCardSource } from "@/lib/home/channel-card-model";
import { mergeDailyViews, sumDailyViews } from "@/lib/home/daily-views";
import { pickPreviousHealth } from "@/lib/home/health-history";
import { buildKpiCards, type KpiCard } from "@/lib/home/kpi-model";
import { buildRecentVideoRows, publishedCoverUrlOf, thumbTextOf, type InsightsByYoutubeId, type RecentVideoRow, type RecentVideoSource } from "@/lib/home/recent-videos";
import { COMBINED_CHANNEL } from "@/lib/channel-health";
import { MONETIZATION_GOAL_SUBS } from "@/lib/monetization-snapshot";
import { weekOverWeekPercent } from "@/app/studio/analytics/channel-page-view";
import { coverOf } from "@/lib/studio";
import { ACTIVE_CHANNELS } from "@/lib/story-flow/board";
import { reconnectFlagsOf } from "./load-alerts";
import type { VideoInsightsSnapshot } from "@/lib/video-insights-snapshot";
import { loadHomeScope, readHistory, readInsights, readMonetization, readStats } from "@/lib/home/read/home-reads";

/** Số ngày của cửa sổ KPI. */
const KPI_WINDOW_DAYS = 28;

/**
 * Bốn thẻ KPI của phạm vi đang xem.
 * @param now - bây giờ
 * @returns bốn thẻ
 */
export async function loadHomeKpis(now: Date): Promise<KpiCard[]> {
  const scope = await loadHomeScope();
  const nowMs = now.getTime();
  const windowMs = KPI_WINDOW_DAYS * MS_PER_DAY;
  const windowStart = new Date(nowMs - windowMs);
  const previousStartMs = nowMs - windowMs - windowMs;
  const previousStart = new Date(previousStartMs);
  const publishedNow = publishedCountBetween(windowStart, now, scope.channels);
  const publishedBefore = publishedCountBetween(previousStart, windowStart, scope.channels);
  const [insights, monetization, history, current, previous] = await Promise.all([
    readInsights(), readMonetization(), readHistory(), publishedNow, publishedBefore,
  ]);
  const health = combinedHealth(insights, scope.channels, nowMs);
  const dailies = scope.channels.map((key) => monetization.channels[key]?.daily);
  const merged = mergeDailyViews(dailies);
  const total = sumDailyViews(merged);
  const weekPercent = merged ? weekOverWeekPercent(merged) : null;
  const historyKey = scope.channel ?? COMBINED_CHANNEL;
  const previousHealth = pickPreviousHealth(history, historyKey, nowMs);
  const previousCount = previous > 0 ? previous : null;
  const kpiInput = { health, previous: previousHealth, views: { total, weekPercent }, published: { current, previous: previousCount } };

  return buildKpiCards(kpiInput);
}

/**
 * Thẻ của từng kênh đang chạy.
 * @param now - bây giờ
 * @returns các thẻ kênh, theo thứ tự kênh đang chạy
 */
export async function loadChannelCards(now: Date): Promise<ChannelCardModel[]> {
  const channels = [...ACTIVE_CHANNELS];
  const [insights, monetization, stats, facts, reconnectFlags] = await Promise.all([
    readInsights(), readMonetization(), readStats(), channelPublishFacts(channels, now), reconnectFlagsOf(channels),
  ]);
  const healths = channelHealth(insights, channels, now.getTime());
  const viewsOf = (youtubeId: string | null): number | null => (youtubeId === null ? null : (stats.videos[youtubeId]?.views ?? null));
  const toCard = (key: string, index: number): ChannelCardModel => {
    const fact = facts.get(key);
    const last = fact?.last ?? null;
    const lastPublished = last ? { chapterNo: last.chapterNo, title: last.title, views: viewsOf(last.youtubeVideoId), thumbText: thumbTextOf(last.title), coverUrl: publishedCoverUrlOf({ videoId: last.videoId, cover: coverOf(last.assets), youtubeVideoId: last.youtubeVideoId }) } : null;
    const source: ChannelCardSource = {
      key, name: channelName(key), isReconnect: reconnectFlags[index] ?? false, monetization: monetization.channels[key], health: healths[index],
      nextPublishAt: fact?.nextPublishAt ?? null, lastPublished, goalSubs: MONETIZATION_GOAL_SUBS,
    };

    return buildChannelCard(source, now);
  };

  return channels.map(toCard);
}

/**
 * CTR và giữ chân theo id video YouTube.
 * @param insights - snapshot insights
 * @returns map id → CTR và giữ chân
 */
function insightsByYoutubeId(insights: VideoInsightsSnapshot): InsightsByYoutubeId {
  const entries = Object.entries(insights).map(([id, insight]) => [id, { ctr: insight.ctr, min2: insight.min2 }] as const);

  return Object.fromEntries(entries);
}

/**
 * Sáu video dài gần nhất của phạm vi đang xem.
 * @param now - bây giờ, để biết video còn hẹn giờ
 * @returns dòng bảng
 */
export async function loadRecentVideos(now: Date): Promise<{ rows: RecentVideoRow[] }> {
  const scope = await loadHomeScope();
  const [videos, stats, insights] = await Promise.all([recentLongVideos(scope.channel, RECENT_VIDEO_LIMIT, ACTIVE_CHANNELS), readStats(), readInsights()]);
  const toSource = (video: (typeof videos)[number]): RecentVideoSource => {
    const isScheduled = video.publishAt !== null && video.publishAt.getTime() > now.getTime();

    return {
      videoId: video.videoId, chapterNo: video.chapterNo, title: video.title, channel: video.channel, channelLabel: channelName(video.channel),
      youtubeVideoId: video.youtubeVideoId, publishAt: video.publishAt, isScheduled, cover: coverOf(video.assets),
    };
  };
  const sources = videos.map(toSource);
  const rows = buildRecentVideoRows(sources, stats.videos, insightsByYoutubeId(insights));

  return { rows };
}
