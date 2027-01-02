import { passesPublicationReview, PUBLICATION_REVIEW_REQUIRED } from "@/lib/crew/publish-evidence";
import { loadQcThresholds } from "@/lib/crew/qc-score";
import { execFile } from "node:child_process";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { videos } from "@/db/schema";
import { loadSecrets } from "@/lib/secrets";
import { loadPromptPack } from "@/lib/prompts/store";
import { canonicalLongAssetName, downloadReleaseAsset } from "./release";
import { PRIMARY_THUMB_FILE, THUMB_IDS, thumbFile } from "./thumb-plan";
import { publishToYoutube } from "./youtube";
import { isAwaitingUploadReconcile, notAwaitingUploadReconcile, reconcileCommand } from "@/lib/youtube-reconcile";
import { YOUTUBE_RECONCILE_UNKNOWN_ID, YOUTUBE_UPLOAD_FAILED_STATUS, YOUTUBE_UPLOAD_RESERVED_STATUS } from "@/lib/constants/youtube-upload.constant";

const run = promisify(execFile);

const READY_VIDEO_STATUS = "ready" satisfies typeof videos.$inferSelect.status;

function reservedUpload(videoId: number) {
  const condition = and(
    eq(videos.id, videoId), eq(videos.status, READY_VIDEO_STATUS), eq(videos.uploadStatus, YOUTUBE_UPLOAD_RESERVED_STATUS),
    isNull(videos.youtubeVideoId), notAwaitingUploadReconcile,
  );

  return condition;
}

function warnStillReserved(error: unknown) {
  console.warn("⚠ Không nhả được chỗ giữ đăng:", error);
}

async function assertNotAwaitingReconcile(videoId: number) {
  const [row] = await db().select({ uploadError: videos.uploadError }).from(videos).where(eq(videos.id, videoId));
  if (isAwaitingUploadReconcile(row?.uploadError)) {
    const command = reconcileCommand({ videoId, youtubeId: YOUTUBE_RECONCILE_UNKNOWN_ID });
    throw new Error(`Video đang chờ đối soát YouTube — không upload lại. Chạy workflow render với video_id = ${command}`);
  }
}

/** Đăng lại YouTube cho video đã render (vd lần trước token hỏng): tải file từ release về rồi upload, không render lại. */
async function uploadReservedVideo(videoId: number, ownerPublication?: true) {
  const reservation = reservedUpload(videoId);
  const [video] = await db().select({ qc: videos.qc, assets: videos.assets }).from(videos).where(reservation);
  if (!video) return;
  const longAssetId = video.assets["long.mp4"];
  if (!passesPublicationReview({ qc: video.qc, assetId: longAssetId, passScore: (await loadQcThresholds()).pass })) {
    throw new Error(PUBLICATION_REVIEW_REQUIRED);
  }
  const dir = await mkdtemp(path.join(tmpdir(), `publish-${videoId}-`));
  try {
    const long = path.join(dir, "long.mp4");
    await downloadReleaseAsset(longAssetId, long);
    const thumbnailId = video.assets[PRIMARY_THUMB_FILE];
    if (thumbnailId) {
      await downloadReleaseAsset(thumbnailId, path.join(dir, PRIMARY_THUMB_FILE));
    }
    const thumbnailPatterns = Object.keys(video.assets).filter((name) => /^thumb-[abc]\.jpg$/.test(name));
    if (thumbnailPatterns.length) {
      await run("gh", ["release", "download", `video-${videoId}`, "--repo", process.env.GITHUB_REPOSITORY!, "--dir", dir,
        ...thumbnailPatterns.flatMap((name) => ["--pattern", name])]);
    }
    const files = await readdir(dir);
    const thumb = files.includes(PRIMARY_THUMB_FILE) ? path.join(dir, PRIMARY_THUMB_FILE) : undefined;
    const exportFiles = {
      ownerPublication,
      long, longAssetId, short: Boolean(video.assets["short.mp4"]) && !canonicalLongAssetName(video.assets).startsWith("owner-revision-"),
      thumb,
      thumbs: THUMB_IDS.filter((id) => files.includes(thumbFile(id))).map((id) => ({ id, file: path.join(dir, thumbFile(id)) })),
    };
    await publishToYoutube(videoId, exportFiles);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** Upload a previously reserved video and release a failed reservation for retry. */
export async function publishFromRelease(videoId: number, ownerPublication?: true): Promise<void> {
  await assertNotAwaitingReconcile(videoId);
  try {
    await uploadReservedVideo(videoId, ownerPublication);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const reservation = reservedUpload(videoId);
    const uploadError = message.slice(0, 1000);
    await db().update(videos).set({ uploadStatus: YOUTUBE_UPLOAD_FAILED_STATUS, uploadError })
      .where(reservation).catch(warnStillReserved);
    throw error;
  }

  if (ownerPublication) {
    await assertNotAwaitingReconcile(videoId);
  }
}

if (process.argv[1]?.endsWith("/publish.ts") || process.argv[1]?.endsWith("\\publish.ts")) {
  const publishCli = async (): Promise<void> => {
    await loadSecrets(true);
    await loadPromptPack();
    await publishFromRelease(Number(process.argv[2]), true);
  };
  publishCli().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
