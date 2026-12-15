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
import { canonicalLongAssetName, downloadReleaseAsset, canonicalThumbnailAssetName } from "./release";
import { THUMB_IDS, thumbFile } from "./thumb-plan";
import { publishToYoutube } from "./youtube";

const run = promisify(execFile);

/** Đăng lại YouTube cho video đã render (vd lần trước token hỏng): tải file từ release về rồi upload, không render lại. */
async function uploadReservedVideo(videoId: number, ownerPublication?: true) {
  const [video] = await db().select({ qc: videos.qc, assets: videos.assets }).from(videos)
    .where(and(eq(videos.id, videoId), eq(videos.status, "ready"), eq(videos.uploadStatus, "uploading"), isNull(videos.youtubeVideoId)));
  if (!video) return;
  const longAssetId = video.assets["long.mp4"];
  if (!passesPublicationReview({ qc: video.qc, assetId: longAssetId, passScore: (await loadQcThresholds()).pass })) {
    throw new Error(PUBLICATION_REVIEW_REQUIRED);
  }
  const dir = await mkdtemp(path.join(tmpdir(), `publish-${videoId}-`));
  try {
    const long = path.join(dir, "long.mp4");
    await downloadReleaseAsset(longAssetId, long);
    const thumbnail = canonicalThumbnailAssetName(video.assets);
    const thumbnailPatterns = Object.keys(video.assets).filter((name) => name === thumbnail || /^thumb-[abc]\.jpg$/.test(name));
    if (thumbnailPatterns.length) {
      await run("gh", ["release", "download", `video-${videoId}`, "--repo", process.env.GITHUB_REPOSITORY!, "--dir", dir,
        ...thumbnailPatterns.flatMap((name) => ["--pattern", name])]);
    }
    const files = await readdir(dir);
    const thumb = files.includes(thumbnail) ? path.join(dir, thumbnail) : undefined;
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
  try {
    await uploadReservedVideo(videoId, ownerPublication);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await db().update(videos).set({ uploadStatus: "failed", uploadError: message.slice(0, 1000) })
      .where(and(eq(videos.id, videoId), eq(videos.status, "ready"), eq(videos.uploadStatus, "uploading"), isNull(videos.youtubeVideoId))).catch(() => undefined);
    throw error;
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
