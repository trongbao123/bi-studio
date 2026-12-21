import { channelName } from "@/lib/channel-filter";
import { weekPublishEvents } from "@/lib/home-queries";
import { bestPublishHour, type BestHour } from "@/lib/home/best-hour";
import { SCHEDULED_UPLOAD } from "@/lib/home/constants/home.constant";
import { weekBounds, weekRangeLabel, weekSchedule, eventStatusOf, type WeekDay, type WeekEventInput } from "@/lib/home/week-schedule";
import { ACTIVE_CHANNELS } from "@/lib/story-flow/board";
import { readFirstTwoDayViews } from "@/lib/video-insights-snapshot";
import { loadHomeScope } from "@/lib/home/read/home-reads";

/** Lịch tuần đã tính xong. */
export interface HomeSchedule {
  /** Bảy ngày Thứ Hai → Chủ Nhật. */
  days: WeekDay[];
  /** Nhãn khoảng tuần. */
  rangeLabel: string;
  /** Số tuần lệch so với tuần này. */
  weekOffset: number;
  /** Giờ đăng đẹp nhất; null khi chưa đủ dữ liệu. */
  best: BestHour | null;
  /** Tên hiển thị của các kênh. */
  channelNames: Record<string, string>;
}

/**
 * Giờ đẹp từ lượt xem 2 ngày đầu của các video trong phạm vi.
 * @param channels - các kênh trong phạm vi
 * @returns giờ đẹp; null khi chưa đủ dữ liệu
 */
async function loadBestHour(channels: string[]): Promise<BestHour | null> {
  const stored = await readFirstTwoDayViews();
  const wanted = new Set(channels);
  const samples = Object.values(stored)
    .filter((entry) => wanted.has(entry.channel) && entry.views !== null)
    .map((entry) => ({ publishedAt: new Date(entry.publishedAt), views: entry.views ?? 0 }));

  return bestPublishHour(samples);
}

/**
 * Lịch tuần của phạm vi đang xem.
 * @param now - bây giờ
 * @param weekOffset - số tuần lệch so với tuần này
 * @returns lịch tuần
 */
export async function loadHomeSchedule(now: Date, weekOffset: number): Promise<HomeSchedule> {
  const scope = await loadHomeScope();
  const { start, end } = weekBounds(now, weekOffset);
  const [rows, best] = await Promise.all([weekPublishEvents(start, end, scope.channels), loadBestHour(scope.channels)]);
  const toEvent = (row: (typeof rows)[number]): WeekEventInput => {
    const isOnYoutube = row.youtubeVideoId !== null || row.uploadStatus === SCHEDULED_UPLOAD;
    const status = eventStatusOf({ isOnYoutube, at: row.at }, now);

    return { at: row.at, channel: row.channel, chapterNo: row.chapterNo, title: row.title, status };
  };
  const events = rows.map(toEvent);
  const days = weekSchedule({ events, now, weekOffset, channels: scope.channels });
  const nameEntries = ACTIVE_CHANNELS.map((key) => [key, channelName(key)] as const);
  const rangeLabel = weekRangeLabel(days);

  const channelNames = Object.fromEntries(nameEntries);

  return { days, rangeLabel, weekOffset, best, channelNames };
}
