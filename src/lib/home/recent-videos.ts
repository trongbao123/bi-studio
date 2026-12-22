import { assetUrl } from "@/lib/asset-url";
import { THUMB_MAX_CHARS, THUMB_WORDS, VIDEO_STATUS_PUBLISHED, VIDEO_STATUS_SCHEDULED, YOUTUBE_THUMB_BASE, YOUTUBE_THUMB_FILE } from "./constants/home.constant";
import { KpiMetric } from "./enums/KpiMetric.enum";
import type { KpiTone } from "./enums/KpiTone.enum";
import { formatDayMonth, formatInt, formatPercentInt, formatPercentOneDecimal } from "./format";
import { kpiTone } from "./kpi";

/** Video dài đầu vào của bảng video gần đây. */
export interface RecentVideoSource {
  /** Video trong studio. */
  videoId: number;
  /** Số chương. */
  chapterNo: number;
  /** Tên chương. */
  title: string;
  /** Khoá kênh. */
  channel: string;
  /** Tên kênh hiển thị. */
  channelLabel: string;
  /** Id video YouTube; null khi chưa lên. */
  youtubeVideoId: string | null;
  /** Giờ đăng hoặc hẹn đăng. */
  publishAt: Date | null;
  /** Đang hẹn giờ, chưa đăng. */
  isScheduled: boolean;
  /** Ảnh bìa video. */
  cover: { file: string; version: number } | null;
}

/** Lượt xem theo id YouTube. */
export type ViewsByYoutubeId = Record<string, { views: number }>;

/** CTR và giữ chân theo id YouTube. */
export type InsightsByYoutubeId = Record<string, { ctr: number | null; min2: number | null }>;

/** Một dòng bảng video gần đây đã tính xong. */
export interface RecentVideoRow {
  /** Khoá dòng, có tiền tố vid-. */
  key: string;
  /** Tiêu đề "Ch.N: tên". */
  title: string;
  /** Khoá kênh. */
  channel: string;
  /** Tên kênh. */
  channelName: string;
  /** Ngày d/m theo giờ VN. */
  dateText: string;
  /** Lượt xem; null khi chưa có. */
  views: number | null;
  /** Lượt xem đã định dạng. */
  viewsText: string;
  /** CTR; null khi chưa có. */
  ctr: number | null;
  /** CTR đã định dạng. */
  ctrText: string;
  /** Màu CTR. */
  ctrTone: KpiTone;
  /** Giữ chân phút 2; null khi chưa có. */
  min2: number | null;
  /** Giữ chân đã định dạng. */
  min2Text: string;
  /** Màu giữ chân. */
  min2Tone: KpiTone;
  /** Chữ trạng thái. */
  statusText: string;
  /** Đã đăng (true) hay hẹn giờ (false). */
  isPublished: boolean;
  /** Trang video. */
  href: string;
  /** Chữ ô thumbnail. */
  thumbText: string;
  /** Ảnh bìa; null khi chưa có. */
  coverUrl: string | null;
}

/**
 * Ô chữ thumbnail: vài từ đầu của tên, viết hoa.
 * @param title - tên chương
 * @returns chữ ngắn
 */
export function thumbTextOf(title: string): string {
  const words = title.trim().split(/\s+/u).slice(0, THUMB_WORDS);
  const text = words.join(" ").toLocaleUpperCase("vi-VN");

  return text.slice(0, THUMB_MAX_CHARS).trim();
}

/**
 * Địa chỉ ảnh bìa của video.
 * @param videoId - video
 * @param cover - ảnh bìa
 * @returns địa chỉ; null khi chưa có bìa
 */
export function coverUrlOf(videoId: number | null, cover: { file: string; version: number } | null): string | null {
  if (videoId === null || cover === null) {
    return null;
  }

  return assetUrl(videoId, cover.file, cover.version);
}

/** Dữ liệu chọn ảnh thật cho một video. */
export interface PublishedCoverInput {
  /** Video trong studio; null khi chưa có. */
  videoId: number | null;
  /** Ảnh bìa asset; null khi chưa có. */
  cover: { file: string; version: number } | null;
  /** Id video YouTube; null khi chưa lên. */
  youtubeVideoId: string | null;
}

/**
 * Ảnh thật của video: ảnh YouTube khi đã lên (luôn tải được, đúng ảnh người xem thấy), rồi ảnh asset; null khi không có ảnh nào.
 * @param input - video, ảnh bìa asset và id YouTube
 * @returns địa chỉ ảnh; null khi chỉ còn ô chữ
 */
export function publishedCoverUrlOf({ videoId, cover, youtubeVideoId }: PublishedCoverInput): string | null {
  if (youtubeVideoId) {
    const youtubeUrl = `${YOUTUBE_THUMB_BASE}/${encodeURIComponent(youtubeVideoId)}/${YOUTUBE_THUMB_FILE}`;

    return youtubeUrl;
  }

  return coverUrlOf(videoId, cover);
}

/**
 * Dòng bảng video gần đây: gộp lượt xem, CTR, giữ chân theo id YouTube.
 * @param sources - video dài, mới nhất trước
 * @param stats - lượt xem theo id YouTube
 * @param insights - CTR và giữ chân theo id YouTube
 * @returns dòng bảng theo đúng thứ tự đầu vào
 */
export function buildRecentVideoRows(sources: RecentVideoSource[], stats: ViewsByYoutubeId, insights: InsightsByYoutubeId): RecentVideoRow[] {
  const toRow = (source: RecentVideoSource): RecentVideoRow => {
    const youtubeId = source.youtubeVideoId;
    const views = youtubeId ? (stats[youtubeId]?.views ?? null) : null;
    const insight = youtubeId ? insights[youtubeId] : undefined;
    const ctr = insight?.ctr ?? null;
    const min2 = insight?.min2 ?? null;
    const isPublished = !source.isScheduled;

    const row: RecentVideoRow = {
      key: `vid-${source.videoId}`, title: `Ch.${source.chapterNo}: ${source.title}`, channel: source.channel, channelName: source.channelLabel,
      dateText: formatDayMonth(source.publishAt), views, viewsText: formatInt(views), ctr, ctrText: formatPercentOneDecimal(ctr),
      ctrTone: kpiTone(KpiMetric.Ctr, ctr), min2, min2Text: formatPercentInt(min2), min2Tone: kpiTone(KpiMetric.Retention, min2),
      statusText: isPublished ? VIDEO_STATUS_PUBLISHED : VIDEO_STATUS_SCHEDULED, isPublished, href: `/videos/${source.videoId}`,
      thumbText: thumbTextOf(source.title), coverUrl: publishedCoverUrlOf({ videoId: source.videoId, cover: source.cover, youtubeVideoId: source.youtubeVideoId }),
    };

    return row;
  };

  return sources.map(toRow);
}
