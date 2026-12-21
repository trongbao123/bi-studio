import { assetUrl } from "@/lib/asset-url";
import type { Chapter, Video } from "@/db/schema";
import type { StoryRow } from "@/lib/story-flow/board";
import { StoryStage } from "@/lib/story-flow/enums/StoryStage.enum";
import { Urgency } from "@/lib/story-flow/enums/Urgency.enum";
import { MINE_URGENCIES } from "./constants/stories.constant";
import type { VideoInsightsSnapshot } from "@/lib/video-insights-snapshot";
import { ProgressBucket } from "./enums/ProgressBucket.enum";
import { ShelfFilter } from "./enums/ShelfFilter.enum";
import { StoryTab } from "./enums/StoryTab.enum";

/** Tên file ảnh bìa của video. */
const THUMBNAIL_FILE = "thumbnail.jpg";

/** Ô tiến độ theo bước đang dừng của chương chưa đăng. */
const BUCKET_BY_STAGE: Record<StoryStage, ProgressBucket> = {
  [StoryStage.Outline]: ProgressBucket.Outline,
  [StoryStage.Write]: ProgressBucket.Writing,
  [StoryStage.ReviewStory]: ProgressBucket.Review,
  [StoryStage.Render]: ProgressBucket.Rendering,
  [StoryStage.ReviewVideo]: ProgressBucket.Review,
  [StoryStage.Publish]: ProgressBucket.Rendering,
};

/** Bìa của một bộ truyện, các trường cần để dựng đường dẫn. */
interface CoverSource {
  /** Video mới nhất có thumbnail; null khi chưa có. */
  coverVideoId: number | null;
  /** Phiên bản asset thumbnail. */
  coverVersion: number | null;
}

/**
 * Tab của một chương: Cần bạn, Máy hoặc Đã đăng — mỗi chương đúng một.
 * @param row - hàng bảng
 * @returns tab
 */
export function tabOf(row: StoryRow): StoryTab {
  if (MINE_URGENCIES.includes(row.flow.urgency)) {
    return StoryTab.Mine;
  }

  return row.flow.urgency === Urgency.Done ? StoryTab.Done : StoryTab.Machine;
}

/**
 * Số chương của từng tab; Tất cả là tổng.
 * @param rows - hàng đang xem
 * @returns số chương theo tab
 */
export function tabCounts(rows: StoryRow[]): Record<StoryTab, number> {
  const counts: Record<StoryTab, number> = { [StoryTab.Mine]: 0, [StoryTab.Machine]: 0, [StoryTab.Done]: 0, [StoryTab.All]: rows.length };
  for (const row of rows) {
    counts[tabOf(row)] += 1;
  }

  return counts;
}

/**
 * Ô tiến độ của một chương.
 * @param row - hàng bảng
 * @returns ô tiến độ
 */
export function bucketOf(row: StoryRow): ProgressBucket {
  if (row.flow.urgency === Urgency.Done) {
    return ProgressBucket.Published;
  }

  return BUCKET_BY_STAGE[row.flow.stage];
}

/**
 * Đếm chương theo ô tiến độ từ danh sách ô đã tính.
 * @param buckets - ô của từng chương
 * @returns số chương theo ô
 */
export function progressFromBuckets(buckets: ProgressBucket[]): Record<ProgressBucket, number> {
  const progress: Record<ProgressBucket, number> = {
    [ProgressBucket.Published]: 0, [ProgressBucket.Rendering]: 0, [ProgressBucket.Review]: 0, [ProgressBucket.Writing]: 0, [ProgressBucket.Outline]: 0,
  };
  for (const bucket of buckets) {
    progress[bucket] += 1;
  }

  return progress;
}

/**
 * Đếm chương theo năm ô tiến độ của một bộ.
 * @param rows - các chương của bộ
 * @returns số chương theo ô
 */
export function progressOf(rows: StoryRow[]): Record<ProgressBucket, number> {
  const progress: Record<ProgressBucket, number> = {
    [ProgressBucket.Published]: 0, [ProgressBucket.Rendering]: 0, [ProgressBucket.Review]: 0, [ProgressBucket.Writing]: 0, [ProgressBucket.Outline]: 0,
  };
  for (const row of rows) {
    progress[bucketOf(row)] += 1;
  }

  return progress;
}

/**
 * Đường dẫn ảnh bìa bộ truyện (thumbnail video mới nhất).
 * @param source - video bìa và phiên bản
 * @returns đường dẫn, null khi chưa có thumbnail
 */
export function coverUrlOf(source: CoverSource): string | null {
  if (source.coverVideoId === null) {
    return null;
  }

  return assetUrl(source.coverVideoId, THUMBNAIL_FILE, source.coverVersion);
}

/**
 * Điểm trung bình làm tròn.
 * @param scores - các điểm
 * @returns điểm trung bình, null khi không có điểm nào
 */
export function averageScore(scores: number[]): number | null {
  if (scores.length === 0) {
    return null;
  }

  const total = scores.reduce((sum, score) => sum + score, 0);

  return Math.round(total / scores.length);
}

/** Việc kế tiếp của một bộ truyện, hiện trong thẻ Kệ. */
export interface SeriesNextTask {
  /** Chữ mô tả, vd "Ch.40 chờ bạn duyệt". */
  text: string;
  /** Nút việc kế tiếp, null khi không cần bạn. */
  action: { label: string; href: string } | null;
  /** Cần chủ kênh làm. */
  isMine: boolean;
}

/**
 * Việc kế tiếp của bộ: chương cần bạn trước, rồi chương máy đang làm.
 * @param rows - chương của bộ, đã xếp gấp trước
 * @returns việc kế tiếp, null khi không còn việc
 */
export function nextTaskOf(rows: StoryRow[]): SeriesNextTask | null {
  const mine = rows.find((row) => tabOf(row) === StoryTab.Mine);
  if (mine) {
    const text = `Ch.${mine.chapterNo} · ${mine.flow.reason}`.trim();

    return { text, action: mine.flow.action, isMine: true };
  }

  const machine = rows.find((row) => tabOf(row) === StoryTab.Machine);

  return machine ? { text: `Máy đang làm Ch.${machine.chapterNo}`, action: null, isMine: false } : null;
}

/** Ô bộ truyện cần để lọc Kệ. */
interface ShelfFilterSource {
  /** Đang bật tự viết. */
  autopilot: boolean;
  /** Tổng số chương. */
  total: number;
}

/** Video đã đăng thuộc một bộ. */
export interface SeriesVideoRef {
  /** Bộ truyện. */
  seriesId: number;
  /** Id video YouTube; chỉ video đã có id (đã đăng hoặc hẹn giờ) mới vào danh sách. */
  youtubeVideoId: string;
}

/** Số liệu YouTube của một bộ, từ snapshot đã đồng bộ. */
export interface SeriesInsight {
  /** Tổng lượt xem 28 ngày; null khi không video nào có số. */
  views: number | null;
  /** CTR (%) trung bình theo lượt hiển thị; null khi thiếu số. */
  ctr: number | null;
  /** Giữ chân phút 2 (%) trung bình; null khi thiếu số. */
  min2: number | null;
}

/**
 * Bộ truyện có khớp chip lọc của Kệ không.
 * @param filter - chip đang chọn
 * @param card - bộ truyện
 * @param rows - chương của bộ
 * @returns true khi giữ lại
 */
export function matchesShelfFilter(filter: ShelfFilter, card: ShelfFilterSource, rows: StoryRow[]): boolean {
  const isAllPublished = card.total > 0 && rows.length === card.total && rows.every((row) => tabOf(row) === StoryTab.Done);
  const predicates: Record<ShelfFilter, boolean> = {
    [ShelfFilter.All]: true,
    [ShelfFilter.Mine]: rows.some((row) => tabOf(row) === StoryTab.Mine),
    [ShelfFilter.Autowrite]: card.autopilot,
    [ShelfFilter.Paused]: !card.autopilot,
    [ShelfFilter.Done]: isAllPublished,
  };

  return predicates[filter];
}

/**
 * Trung bình có trọng số.
 * @param pairs - cặp giá trị và trọng số
 * @returns trung bình, null khi không có cặp nào hoặc tổng trọng số bằng 0
 */
function weightedMean(pairs: { value: number; weight: number }[]): number | null {
  const totalWeight = pairs.reduce((sum, pair) => sum + pair.weight, 0);
  if (totalWeight === 0) {
    return null;
  }

  const weighted = pairs.reduce((sum, pair) => sum + pair.value * pair.weight, 0);

  return weighted / totalWeight;
}

/**
 * Lượt xem, CTR, giữ chân theo bộ từ snapshot; mỗi id YouTube chỉ tính một lần dù có nhiều bản ghi video.
 * @param refs - video đã đăng kèm bộ
 * @param snapshot - snapshot insights theo id YouTube
 * @returns map bộ → số liệu; bộ không có số nào thì vắng
 */
export function insightsBySeries(refs: SeriesVideoRef[], snapshot: VideoInsightsSnapshot): Map<number, SeriesInsight> {
  const keyedRefs = refs.map((ref): [string, SeriesVideoRef] => [`${ref.seriesId}:${ref.youtubeVideoId}`, ref]);
  const uniqueRefs = [...new Map(keyedRefs).values()];
  const grouped = Map.groupBy(uniqueRefs, (ref) => ref.seriesId);
  const insights = new Map<number, SeriesInsight>();
  for (const [seriesId, group] of grouped) {
    const items = group.flatMap((ref) => (snapshot[ref.youtubeVideoId] ? [snapshot[ref.youtubeVideoId]] : []));
    const viewValues = items.flatMap((item) => (item.views === null ? [] : [item.views]));
    if (viewValues.length === 0) {
      continue;
    }

    const ctrPairs = items.flatMap((item) => (item.ctr === null || item.impressions === null ? [] : [{ value: item.ctr, weight: item.impressions }]));
    const min2Pairs = items.flatMap((item) => (item.min2 === null ? [] : [{ value: item.min2, weight: 1 }]));
    const totalViews = viewValues.reduce((sum, views) => sum + views, 0);
    insights.set(seriesId, { views: totalViews, ctr: weightedMean(ctrPairs), min2: weightedMean(min2Pairs) });
  }

  return insights;
}

/** Video của chương, chỉ các trạng thái quyết định cột. */
export interface ChapterVideoStatus {
  /** Trạng thái dựng. */
  status: Video["status"];
  /** Trạng thái đăng YouTube. */
  uploadStatus: Video["uploadStatus"];
}

/** Đầu vào chọn cột Kanban. */
interface KanbanInput {
  /** Trạng thái chương. */
  chapterStatus: Chapter["status"];
  /** Video mới nhất, null khi chưa dựng. */
  video: ChapterVideoStatus | null;
  /** Chương đang có lượt viết chạy. */
  isWriting: boolean;
}

/** Cột theo trạng thái video. */
const BUCKET_BY_VIDEO_STATUS: Record<Video["status"], ProgressBucket> = {
  queued: ProgressBucket.Rendering,
  rendering: ProgressBucket.Rendering,
  failed: ProgressBucket.Rendering,
  ready: ProgressBucket.Rendering,
  awaiting_approval: ProgressBucket.Review,
  held: ProgressBucket.Review,
  published: ProgressBucket.Published,
};

/** Cột theo trạng thái chương khi chưa có video. */
const BUCKET_BY_CHAPTER_STATUS: Record<Chapter["status"], ProgressBucket> = {
  outline: ProgressBucket.Outline,
  draft: ProgressBucket.Review,
  approved: ProgressBucket.Rendering,
};

/** Video dựng lỗi. */
const IS_FAILED_VIDEO: Record<Video["status"], boolean> = {
  queued: false, rendering: false, failed: true, ready: false, awaiting_approval: false, held: false, published: false,
};

/** Video đăng YouTube lỗi. */
const IS_FAILED_UPLOAD: Record<Video["uploadStatus"], boolean> = { none: false, uploading: false, scheduled: false, failed: true };

/**
 * Cột Kanban của chương: đang có lượt viết thì Đang viết, rồi theo video, rồi theo chương.
 * @param input - trạng thái chương, video, lượt viết
 * @returns ô Kanban
 */
export function kanbanBucketOf(input: KanbanInput): ProgressBucket {
  if (input.isWriting) {
    return ProgressBucket.Writing;
  }

  return input.video ? BUCKET_BY_VIDEO_STATUS[input.video.status] : BUCKET_BY_CHAPTER_STATUS[input.chapterStatus];
}

/**
 * Chương này cần chủ kênh ra tay: nháp chờ duyệt, video chờ duyệt, hoặc lỗi dựng/đăng.
 * @param chapterVideo - trạng thái chương và video
 * @returns true khi cần chủ kênh
 */
export function needsOwner(chapterVideo: Omit<KanbanInput, "isWriting">): boolean {
  const { chapterStatus, video } = chapterVideo;
  if (!video) {
    return BUCKET_BY_CHAPTER_STATUS[chapterStatus] === ProgressBucket.Review;
  }

  const isFailed = IS_FAILED_VIDEO[video.status] || IS_FAILED_UPLOAD[video.uploadStatus];

  return isFailed || BUCKET_BY_VIDEO_STATUS[video.status] === ProgressBucket.Review;
}
