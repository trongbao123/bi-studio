import { assetUrl } from "@/lib/asset-url";
import type { StoryRow } from "@/lib/story-flow/board";
import { StoryStage } from "@/lib/story-flow/enums/StoryStage.enum";
import { Urgency } from "@/lib/story-flow/enums/Urgency.enum";
import { MINE_URGENCIES } from "./constants/stories.constant";
import { ProgressBucket } from "./enums/ProgressBucket.enum";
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
    const text = `Ch.${mine.chapterNo} ${mine.flow.reason.toLowerCase()}`.trim();

    return { text, action: mine.flow.action, isMine: true };
  }

  const machine = rows.find((row) => tabOf(row) === StoryTab.Machine);

  return machine ? { text: `Máy đang làm Ch.${machine.chapterNo}`, action: null, isMine: false } : null;
}
