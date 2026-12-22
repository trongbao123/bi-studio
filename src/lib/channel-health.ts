import { FRESH_INSIGHT_DAYS } from "./constants/channel-health.constant";
import { MS_PER_DAY } from "./video-highlights";
import type { VideoInsight, VideoInsightsSnapshot } from "./video-insights-snapshot";

/** Số đo gộp của các video đã đồng bộ gần đây của một kênh; `null` khi chưa có số. */
export type ChannelHealth = {
  /** Khoá kênh. */
  channel: string;
  /** Tổng lượt xem 28 ngày của các video tươi trong snapshot (không phải tổng cả kênh). */
  views: number | null;
  /** Số video tươi đã đóng góp. */
  videoCount: number;
  /** CTR (%) trung bình có trọng số lượt hiển thị. */
  ctr: number | null;
  /** % còn ở phút 2 trung bình cộng. */
  min2: number | null;
};

/** Bộ cộng dồn của một kênh trong một vòng qua snapshot. */
type HealthAccumulator = {
  /** Tổng lượt xem. */
  views: number;
  /** Số video có lượt xem (chính là N của nhãn "N video gần nhất"). */
  viewsCount: number;
  /** Tổng lượt hiển thị của các video có CTR. */
  impressions: number;
  /** Tổng CTR nhân lượt hiển thị. */
  weightedCtr: number;
  /** Tổng "% còn ở phút 2". */
  min2Sum: number;
  /** Số video có "% còn ở phút 2". */
  min2Count: number;
};

/** Bộ cộng dồn rỗng cho một kênh. */
function emptyAccumulator(): HealthAccumulator {
  return { views: 0, viewsCount: 0, impressions: 0, weightedCtr: 0, min2Sum: 0, min2Count: 0 };
}

/** Chốt bộ cộng dồn thành số đo; thiếu dữ liệu thì `null`. */
function toHealth(channel: string, acc: HealthAccumulator): ChannelHealth {
  const views = acc.viewsCount > 0 ? acc.views : null;
  const ctr = acc.impressions > 0 ? acc.weightedCtr / acc.impressions : null;
  const min2 = acc.min2Count > 0 ? acc.min2Sum / acc.min2Count : null;

  return { channel, views, videoCount: acc.viewsCount, ctr, min2 };
}

/** Khoá kênh của số đo gộp nhiều kênh. */
export const COMBINED_CHANNEL = "all";

/**
 * Bộ cộng dồn mới sau khi cộng số đo một video.
 * @param acc - bộ cộng dồn hiện có
 * @param insight - số đo đã đồng bộ của video
 * @returns bộ cộng dồn mới
 */
function addInsight(acc: HealthAccumulator, insight: VideoInsight): HealthAccumulator {
  const { ctr, impressions, views, min2 } = insight;
  const hasWeightedCtr = ctr !== null && impressions !== null && impressions > 0;
  const addedImpressions = hasWeightedCtr ? impressions : 0;
  const addedWeightedCtr = hasWeightedCtr ? ctr * impressions : 0;

  const next: HealthAccumulator = {
    views: acc.views + (views ?? 0),
    viewsCount: acc.viewsCount + (views === null ? 0 : 1),
    impressions: acc.impressions + addedImpressions,
    weightedCtr: acc.weightedCtr + addedWeightedCtr,
    min2Sum: acc.min2Sum + (min2 ?? 0),
    min2Count: acc.min2Count + (min2 === null ? 0 : 1),
  };

  return next;
}

/** Gộp snapshot insights thành sức khoẻ từng kênh theo đúng thứ tự `channels`; chỉ tính entry đồng bộ trong 3 ngày. */
export function channelHealth(snapshot: VideoInsightsSnapshot, channels: string[], now: number): ChannelHealth[] {
  const freshSince = now - FRESH_INSIGHT_DAYS * MS_PER_DAY;
  const initialEntries = channels.map((channel): [string, HealthAccumulator] => [channel, emptyAccumulator()]);
  const accumulators = new Map<string, HealthAccumulator>(initialEntries);

  for (const insight of Object.values(snapshot)) {
    const { channel } = insight;
    if (channel === null) {
      continue;
    }

    const current = accumulators.get(channel);
    const isFresh = insight.at >= freshSince;
    if (current && isFresh) {
      accumulators.set(channel, addInsight(current, insight));
    }
  }

  return channels.map((channel) => toHealth(channel, accumulators.get(channel) ?? emptyAccumulator()));
}

/**
 * Số đo gộp của nhiều kênh: CTR trọng số theo lượt hiển thị chung, giữ chân trung bình cộng mọi video.
 * @param snapshot - snapshot insights
 * @param channels - các kênh cần gộp
 * @param now - bây giờ (epoch ms)
 * @returns số đo gộp, khoá kênh là `COMBINED_CHANNEL`
 */
export function combinedHealth(snapshot: VideoInsightsSnapshot, channels: string[], now: number): ChannelHealth {
  const freshSince = now - FRESH_INSIGHT_DAYS * MS_PER_DAY;
  const wanted = new Set(channels);
  const isCounted = (insight: VideoInsight) => insight.channel !== null && wanted.has(insight.channel) && insight.at >= freshSince;
  const counted = Object.values(snapshot).filter(isCounted);
  const acc = counted.reduce(addInsight, emptyAccumulator());

  return toHealth(COMBINED_CHANNEL, acc);
}
