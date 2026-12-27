import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, videos, type VideoQc } from "@/db/schema";
import { loadQcThresholds } from "@/lib/crew/qc-score";
import type { StoryFlow } from "@/lib/story-flow/flow";
import { chapterHref, describeStoryFlow, videoPhaseOf } from "@/lib/story-flow/flow";
import type { VideoPhase } from "@/lib/story-flow/enums/VideoPhase.enum";
import { videoPanel, type VideoPanelData } from "@/lib/studio";
import type { FootballReview } from "@/lib/football/edition-review";
import { decidePanelActions } from "../panel-decision";
import { listWebImages, webArtProgressForDisplay } from "@/lib/web-artist/queue";
import type { WebArtistItem } from "@/lib/web-artist/web-artist";
import { usesRadioFormat } from "@/lib/story/visual-format";
import { LEAN_PROGRESS_SQL } from "./constants/lean-progress.constant";
import { webTextProgress } from "@/lib/web-text/records";
import { classifyVideoError } from "@/app/videos/video-error";
import { availableVideoTools } from "@/lib/flow/video-tools";
import { videoOwnerColumns } from "@/lib/video-owner-columns";
import { normalizeProgress, type VideoProgress } from "@/lib/flow/progress";
import type { StoryboardIndex } from "@/lib/storyboard/storyboard.types";
import { musicAssetNames } from "./video-detail";
import { EDIT_HELD_ANCHOR, RERENDER_TOOL } from "./constants/video-detail.constant";

/** Mã phân loại lỗi đăng nhập AI hết phiên (`classifyVideoError`). */
const AI_AUTH_ERROR = "ai-auth";

/** Dữ liệu trang một video ở tab Tổng quan. */
export interface VideoDetail {
  /** Dữ liệu panel video dùng chung với trang cũ. */
  panel: VideoPanelData;
  /** Vòng đời của chương chứa video. */
  flow: StoryFlow;
  /** Giai đoạn của video. */
  phase: VideoPhase;
  /** Kết quả QC đã lưu, null khi chưa chấm. */
  qc: VideoQc | null;
  /** Điểm đạt hiện hành của QC. */
  passScore: number;
  /** Tiêu đề YouTube đã soạn, null khi chưa có. */
  title: string | null;
  /** Dựng dừng vì AI hết phiên đăng nhập. */
  isLoginExpired: boolean;
  /** Duyệt đăng được lúc này. */
  canApprove: boolean;
  /** Dựng lại được lúc này. */
  canRerender: boolean;
  /** Đăng lại YouTube được lúc này. */
  canRepublish: boolean;
  /** Trang sửa chương khi chương bị giữ vì lỗi nội dung, null khi không cần. */
  editChapterHref: string | null;
  /** Chỉ mục storyboard (ảnh lưới + đoạn), null khi video chưa có. */
  storyboard: StoryboardIndex | null;
  /** Tiến độ pipeline đã chuẩn hoá, kèm cảnh dài bỏ prompt; rỗng khi chưa có. */
  progress: VideoProgress;
  /** Tên các bản nhạc được ghi công trong lượt dựng; rỗng khi chưa ghi. */
  music: string[];
  /** Bây giờ. */
  now: Date;
  /** Video dựng theo kiểu radio. */
  isRadio: boolean;
  /** Hàng vẽ trên trình duyệt; rỗng khi web không đứng đầu hoặc không phải radio. */
  webImages: WebArtistItem[];
  /** Dấu chủ kênh duyệt chữ và ảnh. */
  approval: { approvedAt: string | null; isSuperseded: boolean };
  /** File trên release của video. */
  assets: Record<string, number>;
  /** Số từ của chương. */
  scriptWords: number;
  /** Bản tin bóng đá: hạn đăng và cảnh báo; null hoặc vắng với kênh khác. */
  football?: FootballReview | null;
}

/**
 * Đọc phần dữ liệu panel chưa có: trạng thái chương, điểm QC từng tiêu chí, tiêu đề YouTube.
 * @param videoId - video
 * @returns hàng dữ liệu, undefined khi không có video
 */
async function loadExtras(videoId: number) {
  const [row] = await db()
    .select({
      chapterStatus: chapters.status,
      hasContent: sql<boolean>`length(trim(${chapters.content})) > 0`,
      qc: videos.qc,
      title: sql<string | null>`${videos.meta}->>'title'`,
      storyboard: sql<StoryboardIndex | null>`${videos.meta}->'storyboard'`,
      progress: LEAN_PROGRESS_SQL,
      musicSources: sql<unknown>`${videos.meta}->'musicSources'`,
      ...videoOwnerColumns,
      visualFormat: videos.visualFormat,
      assets: videos.assets,
      scriptWords: sql<number>`coalesce(array_length(regexp_split_to_array(nullif(trim(${chapters.content}), ''), '\\s+'), 1), 0)`,
      approvedAt: sql<string | null>`${videos.meta}->>'ownerCopyApprovedAt'`,
      isSuperseded: sql<boolean>`coalesce(${videos.meta}->>'ownerFeedbackSuperseded', 'false') not in ('false', '')`,
    })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .where(eq(videos.id, videoId))
    .limit(1);

  return row;
}

/**
 * Gom dữ liệu để dựng tab Tổng quan của một video.
 * @param videoId - video
 * @returns dữ liệu, null khi không có video
 */
export async function loadVideoDetail(videoId: number): Promise<VideoDetail | null> {
  const [panel, extras, thresholds] = await Promise.all([videoPanel(videoId), loadExtras(videoId), loadQcThresholds()]);
  if (!panel || !extras) {
    return null;
  }

  const { card, longAssetId, uploadError, slimRewriting, life } = panel;
  const now = new Date();
  const publishAt = card.publishAt ? new Date(card.publishAt) : null;
  const webArt = (await webArtProgressForDisplay([card.id])).get(card.id) ?? null;
  const webText = (await webTextProgress({ videoIds: [card.id] })).get(card.id) ?? null;
  const video = { id: card.id, status: card.status, uploadStatus: card.uploadStatus, error: card.error, uploadError, youtubeVideoId: card.youtubeVideoId, publishAt, hasExport: Boolean(longAssetId), webArt, webText };
  const flow = describeStoryFlow({ chapterId: panel.chapterId, chapterStatus: extras.chapterStatus, hasContent: extras.hasContent, video, isWebWriting: false, now });
  const tools = availableVideoTools({ hasExport: Boolean(longAssetId), status: card.status, uploadStatus: card.uploadStatus, youtubeVideoId: card.youtubeVideoId, slimRewriting, life, genre: extras.genre, channel: extras.channel });
  const isLoginExpired = classifyVideoError(card.error ?? "").id === AI_AUTH_ERROR;
  const { review: football, canApprove, canRepublish } = await decidePanelActions(panel);

  const editChapterHref = panel.editableChapter ? `${chapterHref(panel.chapterId)}${EDIT_HELD_ANCHOR}` : null;
  const canRerender = !panel.editableChapter && tools.includes(RERENDER_TOOL);
  const phase = videoPhaseOf(video);

  const isRadio = usesRadioFormat({ visualFormat: extras.visualFormat, series: { channel: extras.channel, genre: extras.genre } });
  const webImages = isRadio ? await listWebImages({ videoId: card.id }) : [];
  const approval = { approvedAt: extras.approvedAt, isSuperseded: extras.isSuperseded };
  const radio = { isRadio, webImages, approval, assets: extras.assets, scriptWords: extras.scriptWords };

  return { ...radio, panel, flow, phase, storyboard: extras.storyboard, progress: normalizeProgress(extras.progress), music: musicAssetNames(extras.musicSources), qc: extras.qc, passScore: thresholds.pass, title: extras.title, isLoginExpired, now, editChapterHref, canApprove, canRerender, canRepublish, football };
}
