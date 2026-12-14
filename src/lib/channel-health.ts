import { FRESH_INSIGHT_DAYS } from "./constants/channel-health.constant";
import { MS_PER_DAY } from "./video-highlights";
import type { VideoInsightsSnapshot } from "./video-insights-snapshot";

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
  /** Số video tươi đã đếm. */
  videoCount: number;
  /** Tổng lượt xem. */
  views: number;
  /** Số video có lượt xem. */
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
  return { videoCount: 0, views: 0, viewsCount: 0, impressions: 0, weightedCtr: 0, min2Sum: 0, min2Count: 0 };
}

/** Chốt bộ cộng dồn thành số đo; thiếu dữ liệu thì `null`. */
function toHealth(channel: string, acc: HealthAccumulator): ChannelHealth {
  const views = acc.viewsCount > 0 ? acc.views : null;
  const ctr = acc.impressions > 0 ? acc.weightedCtr / acc.impressions : null;
  const min2 = acc.min2Count > 0 ? acc.min2Sum / acc.min2Count : null;

  return { channel, views, videoCount: acc.videoCount, ctr, min2 };
}

/** Gộp snapshot insights thành sức khoẻ từng kênh theo đúng thứ tự `channels`; chỉ tính entry đồng bộ trong 3 ngày. */
export function channelHealth(snapshot: VideoInsightsSnapshot, channels: string[], now: number): ChannelHealth[] {
  const freshSince = now - FRESH_INSIGHT_DAYS * MS_PER_DAY;
  const initialEntries = channels.map((channel): [string, HealthAccumulator] => [channel, emptyAccumulator()]);
  const accumulators = new Map<string, HealthAccumulator>(initialEntries);

  for (const insight of Object.values(snapshot)) {
    const acc = insight.channel === null ? undefined : accumulators.get(insight.channel);
    if (!acc || insight.at < freshSince) {
      continue;
    }

    acc.videoCount += 1;
    if (insight.views !== null) {
      acc.views += insight.views;
      acc.viewsCount += 1;
    }
    const { ctr, impressions } = insight;
    const hasWeightedCtr = ctr !== null && impressions !== null && impressions > 0;
    if (hasWeightedCtr) {
      acc.impressions += impressions;
      acc.weightedCtr += ctr * impressions;
    }
    if (insight.min2 !== null) {
      acc.min2Sum += insight.min2;
      acc.min2Count += 1;
    }
  }

  return channels.map((channel) => toHealth(channel, accumulators.get(channel) ?? emptyAccumulator()));
}
