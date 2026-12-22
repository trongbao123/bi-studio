import { cache } from "react";
import { channelName, viewChannel } from "@/lib/channel-filter";
import { readHealthHistory, readVideoInsightsSnapshot } from "@/lib/video-insights-snapshot";
import { readMonetizationSnapshot } from "@/lib/monetization-snapshot";
import { ACTIVE_CHANNELS } from "@/lib/story-flow/board";
import { loadTodayGroups } from "@/lib/story-flow/today-board";
import type { StoryRow } from "@/lib/story-flow/board";
import { Urgency } from "@/lib/story-flow/enums/Urgency.enum";
import { liveStatus } from "@/lib/usage-data";
import { readStatsSnapshot } from "@/lib/youtube-stats";

/** Một kênh đang chạy để chọn. */
export interface HomeChannel {
  /** Khoá kênh. */
  key: string;
  /** Tên hiển thị. */
  name: string;
}

/** Phạm vi đang xem của trang: một kênh hoặc cả hai. */
export interface HomeScope {
  /** Kênh đang lọc; null = cả hai kênh. */
  channel: string | null;
  /** Các kênh trong phạm vi. */
  channels: string[];
  /** Hai kênh đang chạy. */
  options: HomeChannel[];
}

/** Số việc cần chủ kênh theo kênh và tổng. */
export interface OwnerCounts {
  /** Tổng số việc cần chủ kênh ở mọi kênh đang chạy. */
  all: number;
  /** Số việc theo khoá kênh. */
  byChannel: Record<string, number>;
}

/** Snapshot CTR/giữ chân đã đồng bộ; một lần đọc cho mỗi yêu cầu. */
export const readInsights = cache(readVideoInsightsSnapshot);

/** Snapshot kiếm tiền; một lần đọc cho mỗi yêu cầu. */
export const readMonetization = cache(readMonetizationSnapshot);

/** Lượt xem video đã đồng bộ; một lần đọc cho mỗi yêu cầu. */
export const readStats = cache(readStatsSnapshot);

/** Trạng thái máy và hạn mức AI; một lần đọc cho mỗi yêu cầu (menu, thẻ dựng và cảnh báo dùng chung). */
export const readLive = cache(liveStatus);

/** Lịch sử CTR/giữ chân; một lần đọc cho mỗi yêu cầu. */
export const readHistory = cache(readHealthHistory);

/**
 * Phạm vi đang xem theo cookie kênh: chỉ hai kênh đang chạy được lọc, kênh khác coi là tất cả.
 * @returns phạm vi
 */
export const loadHomeScope = cache(async (): Promise<HomeScope> => {
  const selected = await viewChannel();
  const isActive = selected !== null && ACTIVE_CHANNELS.includes(selected);
  const channel = isActive ? selected : null;
  const channels = channel ? [channel] : [...ACTIVE_CHANNELS];
  const options = ACTIVE_CHANNELS.map((key) => ({ key, name: channelName(key) }));

  return { channel, channels, options };
});

/**
 * Mọi dòng việc của hai kênh, gấp trước; dùng chung với badge của menu trong cùng yêu cầu.
 * @returns dòng việc cần chủ kênh hoặc máy đang làm
 */
export const loadAllRows = cache(async (): Promise<StoryRow[]> => {
  const groups = await loadTodayGroups();

  return [...groups.urgent, ...groups.yours, ...groups.machine];
});

/**
 * Đếm việc cần chủ kênh (gấp và đến lượt) theo kênh.
 * @param rows - mọi dòng việc
 * @returns tổng và số theo kênh
 */
export function countOwnerByChannel(rows: StoryRow[]): OwnerCounts {
  const zeroEntries = ACTIVE_CHANNELS.map((key) => [key, 0] as const);
  const byChannel: Record<string, number> = Object.fromEntries(zeroEntries);
  const owner = rows.filter((row) => row.flow.urgency !== Urgency.Machine);
  for (const row of owner) {
    if (row.channel in byChannel) {
      byChannel[row.channel] += 1;
    }
  }

  const all = Object.values(byChannel).reduce((sum, count) => sum + count, 0);

  return { all, byChannel };
}
