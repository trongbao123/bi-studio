import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series, videos, type Chapter, type Series } from "@/db/schema";
import { normalizeProgress, type StepProgress } from "@/lib/flow/progress";
import { loadChapterDoctor, type ChapterDoctor } from "@/lib/chapter-doctor";
import { ChapterStatus } from "./enums/ChapterStatus.enum";
import { listChapterWordRows, previousChapters } from "./service";
import { chapterMainVideo, type ChapterMainVideo } from "./series-view";
import { loadWriteProgress, type WriteProgressView } from "./write-progress-query";
import type { ChapterListRow } from "./chapter-list";
import type { ChapterFlowVideo, ChapterFlowVideoStep } from "./chapter-flow";

/** Dữ liệu một lần tải trang chương. */
export interface ChapterWorkspace {
  /** Chương đang mở. */
  chapter: Chapter;
  /** Truyện chứa chương. */
  series: Series;
  /** Các chương cùng truyện kèm số từ, theo số chương. */
  rows: ChapterListRow[];
  /** Video dài mới nhất của chương, null khi chưa có. */
  video: ChapterMainVideo | null;
  /** Dữ kiện các bước dựng, QC, đăng của video đó, null khi chưa có video. */
  videoFlow: ChapterFlowVideo | null;
  /** Điểm Script Doctor, null khi chưa chấm. */
  doctor: ChapterDoctor | null;
  /** Tiến độ viết đã lưu, null khi chưa từng viết. */
  progress: WriteProgressView | null;
  /** Lúc tải dữ liệu, mili giây, để mọi suy luận theo thời gian trong một lần dựng dùng chung một mốc. */
  loadedAt: number;
  /** Các chương trước làm trí nhớ cho prompt thủ công; rỗng khi chương đã duyệt. */
  previous: Awaited<ReturnType<typeof previousChapters>>;
}

/**
 * Đọc các bước dựng, QC và đăng của một video, không kéo cả nhật ký và cảnh.
 * @param video - Video chính của chương.
 * @returns Dữ kiện dải quy trình của video, null khi không còn hàng.
 */
async function loadVideoFlow(video: ChapterMainVideo): Promise<ChapterFlowVideo | null> {
  const [row] = await db().select({
    status: videos.status,
    uploadStatus: videos.uploadStatus,
    youtubeVideoId: videos.youtubeVideoId,
    steps: sql<unknown>`${videos.progress}->'steps'`,
    qcDecision: sql<string | null>`${videos.qc}->>'decision'`,
    qcScore: sql<number | null>`(${videos.qc}->>'score')::float8`,
  }).from(videos).where(eq(videos.id, video.id));
  if (!row) {
    return null;
  }

  const rawSteps = row.steps ?? {};
  const recorded = normalizeProgress({ steps: rawSteps }).steps;
  const toEntry = ([node, step]: [string, StepProgress]): [string, ChapterFlowVideoStep] => [node, { state: step.state, finishedAt: step.finishedAt }];
  const entries = Object.entries(recorded).map(toEntry);
  const steps = Object.fromEntries(entries);

  return {
    id: video.id, status: row.status, uploadStatus: row.uploadStatus, editableHeld: video.editableChapter, steps,
    qcDecision: row.qcDecision, qcScore: row.qcScore, youtubeVideoId: row.youtubeVideoId,
  };
}

/**
 * Tải mọi dữ liệu của trang chương: một truy vấn lấy chương kèm truyện, rồi một lượt song song cho phần còn lại.
 * @param chapterId - Mã chương.
 * @returns Dữ liệu trang, null khi không có chương.
 */
export async function loadChapterWorkspace(chapterId: number): Promise<ChapterWorkspace | null> {
  const [found] = await db().select({ chapter: chapters, series }).from(chapters).innerJoin(series, eq(series.id, chapters.seriesId)).where(eq(chapters.id, chapterId));
  if (!found) {
    return null;
  }

  const { chapter } = found;
  const needsPrevious = chapter.status !== ChapterStatus.Approved;
  const previousLoad = needsPrevious ? previousChapters(chapter) : [];
  const [rows, video, doctor, progress, previous] = await Promise.all([
    listChapterWordRows(chapter.seriesId),
    chapterMainVideo(chapter.id),
    loadChapterDoctor(chapter.id),
    loadWriteProgress(chapter.id),
    previousLoad,
  ]);

  const videoFlow = video ? await loadVideoFlow(video) : null;

  return { chapter, series: found.series, rows, video, videoFlow, doctor, progress, loadedAt: Date.now(), previous };
}
