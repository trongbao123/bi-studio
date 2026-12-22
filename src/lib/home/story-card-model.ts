import type { StoryRow } from "@/lib/story-flow/board";
import { StoryStage } from "@/lib/story-flow/enums/StoryStage.enum";
import { Urgency } from "@/lib/story-flow/enums/Urgency.enum";
import { chapterHref } from "@/lib/story-flow/flow";
import { MAX_WRITING_STORIES, PERCENT_FULL } from "./constants/home.constant";
import { ScoreKind } from "./enums/ScoreKind.enum";
import { formatInt } from "./format";
import { describeScore, type ScoreView } from "./score";

/** Một truyện đang viết hiện ở thẻ. */
export interface WritingStory {
  /** Khoá dòng, có tiền tố story-. */
  key: string;
  /** Số chương. */
  chapterNo: number;
  /** Tiêu đề "Ch.N: tên". */
  title: string;
  /** Khoá kênh. */
  channel: string;
  /** Tên kênh. */
  channelName: string;
  /** Chữ trạng thái bước. */
  stateLabel: string;
  /** Số từ đã viết. */
  words: number;
  /** Mục tiêu số từ; null khi không biết. */
  targetWords: number | null;
  /** Phần trăm tới mục tiêu; null khi chưa có chữ hoặc không biết mục tiêu. */
  percent: number | null;
  /** Chữ "9.800/17.000 từ"; null khi không có thanh. */
  wordsText: string | null;
  /** Điểm dàn ý khi chưa có chữ; null khi chưa chấm. */
  outlineScore: ScoreView | null;
  /** Trang chương. */
  href: string;
}

/**
 * Chương đang viết hoặc chờ viết, không phải việc đã xong.
 * @param row - dòng việc
 * @returns true khi đang ở bước Viết
 */
function isWriting(row: StoryRow): boolean {
  return row.flow.stage === StoryStage.Write && row.flow.urgency !== Urgency.Done;
}

/**
 * Phần trăm tới mục tiêu số từ.
 * @param words - số từ đã viết
 * @param target - mục tiêu; null khi không biết
 * @returns phần trăm kẹp 100; null khi chưa có chữ hoặc không biết mục tiêu
 */
function percentOf(words: number, target: number | null): number | null {
  if (target === null || target <= 0) {
    return null;
  }

  if (words <= 0) {
    return null;
  }

  const ratio = words / target;
  const percent = Math.round(ratio * PERCENT_FULL);

  return Math.min(PERCENT_FULL, percent);
}

/**
 * Tối đa ba truyện đang viết, mới cập nhật trước.
 * @param rows - mọi dòng việc
 * @param targetBySeries - mục tiêu số từ theo bộ truyện
 * @param outlineByChapter - điểm dàn ý theo chương
 * @returns các truyện đang viết
 */
export function buildWritingStories(rows: StoryRow[], targetBySeries: Map<number, number>, outlineByChapter: Map<number, number>): WritingStory[] {
  const latest = rows.filter(isWriting).sort((left, right) => right.updatedAt.getTime() - left.updatedAt.getTime()).slice(0, MAX_WRITING_STORIES);
  const toStory = (row: StoryRow): WritingStory => {
    const targetWords = targetBySeries.get(row.seriesId) ?? null;
    const percent = percentOf(row.words, targetWords);
    const hasBar = percent !== null && targetWords !== null;
    const wordsText = hasBar ? `${formatInt(row.words)}/${formatInt(targetWords)} từ` : null;
    const outlineScore = row.words > 0 ? null : describeScore(ScoreKind.Outline, row.channel, outlineByChapter.get(row.chapterId) ?? null);

    return {
      key: `story-${row.chapterId}`, chapterNo: row.chapterNo, title: `Ch.${row.chapterNo}: ${row.title}`, channel: row.channel, channelName: row.channelLabel,
      stateLabel: row.flow.stateLabel, words: row.words, targetWords, percent, wordsText, outlineScore, href: chapterHref(row.chapterId),
    };
  };

  return latest.map(toStory);
}
