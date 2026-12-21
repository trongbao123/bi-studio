import { liveStatus } from "@/lib/usage-data";
import { buildWritingStories, type WritingStory } from "@/lib/home/story-card-model";
import { describeRenderCard, type RenderCardModel, type WebArtCard } from "@/lib/home/render-card-model";
import { chapterDoctorScores, seriesTargetWords } from "@/lib/home-queries";
import { webArtProgressForDisplay } from "@/lib/web-artist/queue";
import type { StoryRow } from "@/lib/story-flow/board";
import { loadAllRows, loadHomeScope } from "./home-reads";

/**
 * Thẻ đang dựng: video đang dựng, hàng chờ và chương chờ vẽ ảnh web.
 * @returns thẻ đang dựng
 */
export async function loadRenderCard(): Promise<RenderCardModel> {
  const [live, rows] = await Promise.all([liveStatus(), loadAllRows()]);
  const renderingId = live.rendering?.id ?? null;
  const renderingRow = rows.find((row) => row.videoId !== null && row.videoId === renderingId);
  const chapter = renderingRow ? { chapterNo: renderingRow.chapterNo, title: renderingRow.title, channel: renderingRow.channel } : null;
  const webArt = await loadWebArtCard(rows);

  return describeRenderCard({ rendering: live.rendering, queued: live.queued, chapter, webArt });
}

/**
 * Chương đầu tiên đang chờ extension vẽ ảnh trên web, kèm tiến độ.
 * @param rows - mọi dòng việc
 * @returns tiến độ vẽ; null khi không có chương nào đang chờ
 */
async function loadWebArtCard(rows: StoryRow[]): Promise<WebArtCard | null> {
  const waiting = rows.filter((row) => row.flow.waitingForWebArt && row.videoId !== null);
  const videoIds = waiting.map((row) => row.videoId ?? 0);
  const progressByVideo = await webArtProgressForDisplay(videoIds);
  const waitingRow = waiting.find((row) => progressByVideo.has(row.videoId ?? 0));
  const progress = progressByVideo.get(waitingRow?.videoId ?? 0);
  if (!waitingRow || !progress) {
    return null;
  }

  const { chapterNo, title, channel } = waitingRow;

  return { done: progress.done, total: progress.total, chapterNo, title, channel };
}

/**
 * Truyện đang viết của phạm vi đang xem, tối đa 3.
 * @returns các truyện đang viết, kèm tên kênh đã có trong dòng
 */
export async function loadWritingStories(): Promise<WritingStory[]> {
  const [rows, scope] = await Promise.all([loadAllRows(), loadHomeScope()]);
  const channels = new Set(scope.channels);
  const inScope = rows.filter((row) => channels.has(row.channel));
  const seriesIds = inScope.map((row) => row.seriesId);
  const chapterIds = inScope.map((row) => row.chapterId);
  const [targets, scores] = await Promise.all([seriesTargetWords(seriesIds), chapterDoctorScores(chapterIds)]);
  const outlineEntries = [...scores].flatMap(([chapterId, score]) => (score.outline === null ? [] : [[chapterId, score.outline] as const]));
  const outline = new Map(outlineEntries);

  return buildWritingStories(inScope, targets, outline);
}
