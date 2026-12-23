import { and, desc, eq, inArray, like, notInArray, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, chapters, series, videos, type Video } from "@/db/schema";
import { channelName } from "@/lib/channel-filter";
import { coverOf } from "@/lib/studio";
import { webArtProgressForDisplay } from "@/lib/web-artist/queue";
import { webTextProgress } from "@/lib/web-text/records";
import { ACTIVE_CHANNELS } from "./channels";
import { describeStoryFlow, type StoryFlow, type StoryFlowVideo } from "./flow";
import { Urgency } from "./enums/Urgency.enum";

export { ACTIVE_CHANNELS };

/** Tiền tố khoá `app_settings` extension giữ chương khi đang viết trên web. */
const WEB_WRITE_LEASE_PREFIX = "webWriteLease:";

/** Số mili giây một phút. */
const MS_PER_MINUTE = 60_000;

/** Khoá giữ chương quá chừng này phút coi như hết hạn (khớp hạn giữ của extension). */
const WEB_WRITE_LEASE_MINUTES = 40;

/** Hạn giữ chương tính bằng mili giây. */
const WEB_WRITE_LEASE_MS = WEB_WRITE_LEASE_MINUTES * MS_PER_MINUTE;

/** Tên file video dài trong `videos.assets` — có nghĩa là đã dựng xong. */
const LONG_EXPORT_ASSET = "long.mp4";

/** Thứ tự nhóm trên bảng: gấp trước, đã đăng cuối. */
const URGENCY_ORDER: readonly Urgency[] = [Urgency.Urgent, Urgency.Yours, Urgency.Machine, Urgency.Done];

/** Một chương trên bảng Truyện / Hôm nay. */
export interface StoryRow {
  /** Chương. */
  chapterId: number;
  /** Số chương trong bộ. */
  chapterNo: number;
  /** Tên chương. */
  title: string;
  /** Bộ truyện. */
  seriesId: number;
  /** Tên bộ truyện. */
  seriesTitle: string;
  /** Khoá kênh. */
  channel: string;
  /** Tên kênh hiển thị. */
  channelLabel: string;
  /** Số từ của truyện (0 khi chưa viết). */
  words: number;
  /** Video mới nhất, null khi chưa dựng. */
  videoId: number | null;
  /** Độ dài video (giây). */
  durationSec: number | null;
  /** Id video YouTube của video mới nhất; null khi chưa lên. */
  youtubeVideoId: string | null;
  /** Ảnh bìa video: tên file + phiên bản, null khi chưa có. */
  cover: { file: string; version: number } | null;
  /** Vòng đời chương. */
  flow: StoryFlow;
  /** Lần cập nhật cuối, để xếp mới trước. */
  updatedAt: Date;
}

/** Tuỳ chọn đọc bảng. */
export interface StoryBoardQuery {
  /** Chỉ một kênh; null = các kênh đang chạy (hoặc đã dừng nếu `paused`). */
  channel: string | null;
  /** Xem các kênh đã dừng thay vì kênh đang chạy. */
  paused: boolean;
  /** Bây giờ. */
  now?: Date;
}

/**
 * Điều kiện lọc kênh của bảng.
 * @param query - tuỳ chọn đọc
 * @returns điều kiện SQL
 */
function channelCondition(query: StoryBoardQuery): SQL {
  if (query.channel) {
    return eq(series.channel, query.channel);
  }

  const activeChannels = [...ACTIVE_CHANNELS];

  return query.paused ? notInArray(series.channel, activeChannels) : inArray(series.channel, activeChannels);
}

/**
 * Các chương extension đang viết trên web (khoá giữ còn hạn).
 * @param now - bây giờ
 * @returns tập id chương
 */
export async function webWritingChapterIds(now: Date): Promise<Set<number>> {
  const leases = await db().select({ key: appSettings.key, updatedAt: appSettings.updatedAt })
    .from(appSettings).where(like(appSettings.key, `${WEB_WRITE_LEASE_PREFIX}%`));
  const freshLeases = leases.filter((lease) => now.getTime() - lease.updatedAt.getTime() < WEB_WRITE_LEASE_MS);
  const chapterIds = freshLeases.map((lease) => Number(lease.key.slice(WEB_WRITE_LEASE_PREFIX.length)));

  return new Set(chapterIds);
}

/**
 * Xếp bảng: theo nhóm độ gấp, trong nhóm mới cập nhật trước.
 * @param left - hàng trái
 * @param right - hàng phải
 * @returns số âm khi `left` đứng trước
 */
export function compareStoryRows(left: StoryRow, right: StoryRow): number {
  const groupDelta = URGENCY_ORDER.indexOf(left.flow.urgency) - URGENCY_ORDER.indexOf(right.flow.urgency);
  if (groupDelta !== 0) {
    return groupDelta;
  }

  return right.updatedAt.getTime() - left.updatedAt.getTime();
}

/** Video mới nhất của một chương, các trường bảng cần. */
type LatestVideo = StoryFlowVideo & Pick<Video, "chapterId" | "durationSec" | "assets" | "updatedAt">;

/**
 * Video dài mới nhất của từng chương — cùng luật với `chapterMainVideo`: bỏ Short, bản gộp và bản viết lại đã bị thay.
 * @param chapterIds - các chương
 * @returns map chương → video
 */
async function latestVideos(chapterIds: number[]): Promise<Map<number, LatestVideo>> {
  if (chapterIds.length === 0) {
    return new Map();
  }

  const rows = await db().selectDistinctOn([videos.chapterId], {
    chapterId: videos.chapterId, id: videos.id, status: videos.status, uploadStatus: videos.uploadStatus, error: videos.error,
    uploadError: videos.uploadError, youtubeVideoId: videos.youtubeVideoId, publishAt: videos.publishAt, durationSec: videos.durationSec,
    assets: videos.assets, updatedAt: videos.updatedAt,
  }).from(videos)
    .where(and(
      inArray(videos.chapterId, chapterIds),
      sql`${videos.meta}->'compilation' is null and ${videos.meta}->'shortClip' is null`,
      sql`${videos.meta}->>'elderRewriteState' is distinct from 'superseded'`,
    ))
    .orderBy(videos.chapterId, desc(videos.id));
  const videoIds = rows.map((row) => row.id);
  const webArtByVideo = await webArtProgressForDisplay(videoIds);
  const webTextByVideo = await webTextProgress({ videoIds });
  const entries = rows.map((row) => [row.chapterId, { ...row, hasExport: Boolean(row.assets[LONG_EXPORT_ASSET]), webArt: webArtByVideo.get(row.id) ?? null, webText: webTextByVideo.get(row.id) ?? null }] as const);

  return new Map(entries);
}

/**
 * Đọc mọi chương của các kênh cần xem, kèm video dài mới nhất và vòng đời, xếp gấp trước.
 * @param query - kênh, xem kênh đã dừng, bây giờ
 * @returns các hàng của bảng
 */
export async function loadStoryBoard(query: StoryBoardQuery): Promise<StoryRow[]> {
  const now = query.now ?? new Date();
  const wordCountSql = sql<number>`length(${chapters.content}) - length(replace(${chapters.content}, ' ', '')) + 1`.mapWith(Number);
  const rows = await db().select({
    chapterId: chapters.id, chapterNo: chapters.number, title: chapters.title, status: chapters.status,
    hasContent: sql<boolean>`btrim(${chapters.content}) <> ''`, words: wordCountSql, chapterUpdatedAt: chapters.updatedAt,
    seriesId: series.id, seriesTitle: series.title, channel: series.channel,
  }).from(chapters)
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(channelCondition(query));
  const chapterIds = rows.map((row) => row.chapterId);
  const videoByChapter = await latestVideos(chapterIds);
  const writingIds = await webWritingChapterIds(now);
  const toRow = (row: typeof rows[number]): StoryRow => {
    const video = videoByChapter.get(row.chapterId) ?? null;
    const isWebWriting = writingIds.has(row.chapterId);
    const flow = describeStoryFlow({ chapterId: row.chapterId, chapterStatus: row.status, hasContent: row.hasContent, video, isWebWriting, now });
    const isVideoNewer = Boolean(video) && (video?.updatedAt.getTime() ?? 0) > row.chapterUpdatedAt.getTime();
    const updatedAt = isVideoNewer && video ? video.updatedAt : row.chapterUpdatedAt;
    const cover = video ? coverOf(video.assets) : null;
    const words = row.hasContent ? row.words : 0;

    return {
      chapterId: row.chapterId, chapterNo: row.chapterNo, title: row.title, seriesId: row.seriesId, seriesTitle: row.seriesTitle,
      channel: row.channel, channelLabel: channelName(row.channel), words, videoId: video?.id ?? null,
      durationSec: video?.durationSec ?? null, youtubeVideoId: video?.youtubeVideoId ?? null, cover, flow, updatedAt,
    };
  };
  const storyRows = rows.map(toRow);

  return storyRows.sort(compareStoryRows);
}
