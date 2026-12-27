import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { appSettings, videos } from "@/db/schema";
import { withReservedTransaction } from "@/db/transaction";
import { draftSchema, edlDraftKey } from "@/lib/crew/edl-draft";
import { passesPublicationReview, PUBLICATION_REVIEW_REQUIRED } from "@/lib/crew/publish-evidence";
import { loadQcThresholds } from "@/lib/crew/qc-score";
import { dispatchPublish } from "@/lib/story/videos";
import { elderPublicationHeld } from "@/lib/story/life-elder-publication";
import { LIFE_ELDER_REWRITE_QUEUE_LOCK } from "@/lib/story/constants/life-elder-rewrite.constant";
import { notAwaitingUploadReconcile } from "@/lib/youtube-reconcile";
import { YOUTUBE_UPLOAD_RESERVED_STATUS } from "@/lib/constants/youtube-upload.constant";
import { videoOwnerColumns } from "@/lib/video-owner-columns";
import { assertPublishable } from "@/../pipeline/football-publication";

type PublishReservation = { videoId: number; reviewedAssetId?: number };

function claimPublish(connection: ReturnType<typeof db>, { videoId, reviewedAssetId }: PublishReservation) {
  const sourceAssetMatches = reviewedAssetId === undefined ? undefined : sql`${videos.assets}->>'long.mp4' = ${String(reviewedAssetId)}`;
  const reservationConditions = and(
    eq(videos.id, videoId), sql`${videos.status} = 'ready'`, isNull(videos.youtubeVideoId),
    inArray(videos.uploadStatus, ["none", "failed"]),
    sql`${videos.meta}->>'slimRewriting' is distinct from 'true'`,
    sql`not ${elderPublicationHeld}`, sourceAssetMatches, notAwaitingUploadReconcile,
  );
  const now = new Date();
  const approvalMark = JSON.stringify({ ownerCopyApprovedAt: now.toISOString() });
  const meta = sql`${videos.meta} || ${approvalMark}::jsonb`;
  const claim = connection.update(videos)
    .set({ meta, uploadStatus: YOUTUBE_UPLOAD_RESERVED_STATUS, uploadError: null, updatedAt: now })
    .where(reservationConditions)
    .returning({ id: videos.id });

  return claim;
}

/** Reserve the video once before dispatching its publishing workflow. */
export async function reserveVideoPublish({ videoId, reviewedAssetId }: PublishReservation): Promise<string> {
  const passScore = (await loadQcThresholds()).pass;
  const { claimed, target } = await withReservedTransaction(async (connection) => {
    await connection.execute(sql`select pg_advisory_xact_lock(${LIFE_ELDER_REWRITE_QUEUE_LOCK})`);
    // Draft writers lock the video row before writing. Read the draft after acquiring that lock.
    const columns = { assets: videos.assets, qc: videos.qc, chapterId: videos.chapterId, ...videoOwnerColumns };
    const [video] = await connection.select(columns).from(videos).where(eq(videos.id, videoId)).for("update");
    const assetId = video?.assets["long.mp4"];
    if (!passesPublicationReview({ qc: video?.qc, assetId, passScore })) throw new Error(PUBLICATION_REVIEW_REQUIRED);
    const [setting] = await connection.select({ value: appSettings.value }).from(appSettings)
      .where(eq(appSettings.key, edlDraftKey(videoId)));
    const draft = draftSchema.safeParse(setting?.value);
    if (draft.success && draft.data.sourceAssetId === assetId && draft.data.ops.length > 0) {
      throw new Error("Dựng lại hoặc hoàn tác nháp trước khi đăng bản đang xem.");
    }

    const reserved = await claimPublish(connection, { videoId, reviewedAssetId });

    return { claimed: reserved, target: video };
  });
  if (!claimed.length) {
    const reason = reviewedAssetId === undefined
      ? "Không đăng được: video chưa render xong, đang đăng, hoặc đã có trên YouTube."
      : "Không đăng được. Bản xuất có thể đã đổi hoặc video đang được xử lý.";
    throw new Error(reason);
  }
  const fail = (msg: string) => db().update(videos).set({ uploadStatus: "failed", uploadError: msg }).where(eq(videos.id, videoId));
  try {
    if (target) {
      await assertPublishable(target);
    }

    if (!(await dispatchPublish(videoId))) {
      await fail("Chưa cấu hình GH_TOKEN/GH_REPO trên Vercel — không gọi được GitHub Actions.");
      throw new Error("Chưa cấu hình GH_TOKEN/GH_REPO trên Vercel.");
    }
  } catch (e) {
    await fail(e instanceof Error ? e.message : String(e));
    throw e;
  }
  revalidatePath("/videos", "layout");
  return "Đang đăng lên YouTube…";
}
