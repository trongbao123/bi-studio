import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, chapters, series, videos } from "@/db/schema";
import { draftSchema, edlDraftKey } from "@/lib/crew/edl-draft";
import { isLifeStory } from "@/lib/story/life";
import { pendingLegacyOps } from "./desk-policy";
import { requiresEditorApproval } from "./publication";
import { RadioMediaFile } from "./enums/RadioMediaFile.enum";
import { passesPublicationReview } from "@/lib/crew/publish-evidence";
import { loadQcThresholds } from "@/lib/crew/qc-score";
import { elderPublicationHeld } from "@/lib/story/life-elder-publication";

/** Trạng thái xuất bản của video Chuyện đời cùng nháp cũ còn hiệu lực. */
export interface EditorDeskRecord {
  /** Trạng thái video trong kho. */
  status: typeof videos.$inferSelect["status"];
  /** Trạng thái tải lên YouTube. */
  uploadStatus: typeof videos.$inferSelect["uploadStatus"];
  /** ID video trên YouTube; null nghĩa là chưa đăng. */
  youtubeVideoId: string | null;
  /** Lỗi gần nhất của video. */
  error: string | null;
  /** Các file của Release hiện tại. */
  assets: Record<string, number>;
  /** Bản xuất còn cờ chờ chủ kênh duyệt. */
  approvalPending: boolean;
  /** Số thao tác nháp ở màn cũ cho đúng bản xuất hiện tại. */
  legacyDraftOps: number;
  /** QC đủ điều kiện đăng cho đúng bản dài hiện tại. */
  qcPassed: boolean;
  /** Video đang giữ để viết lại. */
  slimRewriting: boolean;
  /** Chương hoặc bản gộp bị giữ ở luồng viết lại cho người lớn tuổi. */
  elderHeld: boolean;
}

/** Đọc trạng thái duyệt/đăng và nháp màn cũ; null khi video không có hoặc không phải Chuyện đời. */
export async function readEditorDesk(videoId: number): Promise<EditorDeskRecord | null> {
  const [video] = await db().select({
    status: videos.status, uploadStatus: videos.uploadStatus, youtubeVideoId: videos.youtubeVideoId, error: videos.error,
    assets: videos.assets, meta: videos.meta, genre: series.genre, qc: videos.qc, elderHeld: elderPublicationHeld,
  }).from(videos).innerJoin(chapters, eq(chapters.id, videos.chapterId)).innerJoin(series, eq(series.id, chapters.seriesId))
    .where(eq(videos.id, videoId)).limit(1);
  if (!video || !isLifeStory(video)) return null;

  const [setting] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, edlDraftKey(videoId))).limit(1);
  const parsed = draftSchema.safeParse(setting?.value);
  const draft = parsed.success ? parsed.data : null;
  const assetId = video.assets[RadioMediaFile.Long] ?? null;
  const legacyDraftOps = pendingLegacyOps({ draft, assetId });
  const { status, uploadStatus, youtubeVideoId, error, assets, meta, qc, elderHeld } = video;
  const approvalPending = requiresEditorApproval({ assets, meta });
  const passScore = (await loadQcThresholds()).pass;
  const qcPassed = passesPublicationReview({ qc, assetId, passScore });
  const slimRewriting = Boolean(meta?.slimRewriting);

  return { status, uploadStatus, youtubeVideoId, error, assets, approvalPending, legacyDraftOps, qcPassed, slimRewriting, elderHeld };
}
