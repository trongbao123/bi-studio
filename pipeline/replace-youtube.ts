import { hasLifeElderRewriteHold } from "@/lib/story/life-elder-hold";
import { companionUploads } from "@/lib/companion-schedule";
import { passesPublicationReview, PUBLICATION_REVIEW_REQUIRED } from "@/lib/crew/publish-evidence";
import { loadQcThresholds } from "@/lib/crew/qc-score";
// Thay bản đã hẹn giờ trên YouTube bằng bản render mới (vd thêm nhạc) — CHỈ khi video CHƯA công chiếu (chưa có view).
// Xoá video + Short cũ, giữ nguyên giờ hẹn, rồi đăng lại từ file trên release. CLI: render.ts "replace:<videoId>".
import { execFile } from "node:child_process";
import { mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series, videos, type Series, type VideoMeta } from "@/db/schema";
import { isLifeStory } from "@/lib/story/life";
import { loadSecrets } from "@/lib/secrets";
import { accessToken, channelOfVideo, getYoutubeAuth } from "@/lib/youtube";
import { approvedCopyOf } from "./owner-copy";
import { downloadReleaseAsset, canonicalThumbnailAssetName } from "./release";
import { publishToYoutube } from "./youtube";
import { YOUTUBE_RECONCILE_UNKNOWN_ID } from "@/lib/constants/youtube-upload.constant";
import { isAwaitingUploadReconcile, reconcileCommand } from "@/lib/youtube-reconcile";

const run = promisify(execFile);

function hasStaleTitle({ story, meta, chapterTitle }: { story: Series; meta: VideoMeta; chapterTitle: string }): boolean {
  const followsChapterTitle = isLifeStory(story) && !approvedCopyOf(meta);

  return followsChapterTitle && meta.title !== chapterTitle;
}

export async function replaceOnYoutube(videoId: number) {
  const [v] = await db().select().from(videos).where(eq(videos.id, videoId));
  if (!v) throw new Error(`Không có video #${videoId}.`);

  const chapterRewriteHeld = v.meta?.slimRewriting || await hasLifeElderRewriteHold(v.chapterId);
  if (chapterRewriteHeld) {
    throw new Error("Video đang giữ viết lại; không thay hoặc xoá bản YouTube hiện có.");
  }

  await loadSecrets(true);
  if (!v.youtubeVideoId) throw new Error(`Video #${videoId} chưa có trên YouTube — dùng nút Đăng.`);
  if (!v.publishAt || v.publishAt.getTime() < Date.now() + 30 * 60_000) throw new Error("Video đã/sắp công chiếu — không xoá (mất view).");
  if (v.status !== "published") throw new Error(`Video #${videoId} đang ${v.status} — chờ render xong.`);
  const longAssetId = v.assets["long.mp4"];
  if (!passesPublicationReview({ qc: v.qc, assetId: longAssetId, passScore: (await loadQcThresholds()).pass })) throw new Error(PUBLICATION_REVIEW_REQUIRED);
  // Chuyện đời: tiêu đề = tiêu đề truyện MỚI NHẤT (render chạy song song có thể đã ghi lại tiêu đề cũ đọc lúc khởi động).
  const [c] = await db().select().from(chapters).where(eq(chapters.id, v.chapterId));
  const [s] = await db().select().from(series).where(eq(series.id, c.seriesId));
  if (v.meta && hasStaleTitle({ story: s, meta: v.meta, chapterTitle: c.title })) {
    await db().update(videos).set({ meta: { ...v.meta, title: c.title.slice(0, 100) } }).where(eq(videos.id, videoId));
    console.log(`  Tiêu đề theo truyện: ${c.title}`);
  }
  // Tải file mới TRƯỚC khi xoá bản cũ: thiếu file thì dừng, bản cũ vẫn còn.
  const dir = await mkdtemp(path.join(tmpdir(), `replace-${videoId}-`));
  const long = path.join(dir, "long.mp4");
  await downloadReleaseAsset(longAssetId, long);
  const thumbnail = canonicalThumbnailAssetName(v.assets);
  if (v.assets["thumbnail.jpg"]) {
    await run("gh", ["release", "download", `video-${videoId}`, "--repo", process.env.GITHUB_REPOSITORY!, "--dir", dir, "--pattern", thumbnail]);
  }
  const files = await readdir(dir);
  const auth = await getYoutubeAuth(await channelOfVideo(videoId));
  if (!auth) throw new Error("Chưa kết nối YouTube.");
  const token = await accessToken(auth.refreshToken);
  for (const id of [v.youtubeVideoId, ...companionUploads(v.meta, v.youtubeShortId).map((clip) => clip.id)]) {
    if (!id) continue;
    const res = await fetch(`https://www.googleapis.com/youtube/v3/videos?id=${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok && res.status !== 404) throw new Error(`Xoá ${id} lỗi: ${res.status} ${(await res.text()).slice(0, 200)}`);
    console.log(`  🗑 Đã xoá bản cũ youtu.be/${id} (chưa công chiếu)`);
  }
  // Giữ publishAt → publishToYoutube (keepOrNextSlot) đăng lại đúng giờ hẹn cũ.
  await db().update(videos).set({ youtubeVideoId: null, youtubeUrl: null, youtubeShortId: null, uploadStatus: "uploading", uploadError: null }).where(eq(videos.id, videoId));
  const thumb = files.includes(thumbnail) ? path.join(dir, thumbnail) : undefined;
  await publishToYoutube(videoId, {
    ownerPublication: true, long, longAssetId,
    thumb,
  });
  await reportReplacement(videoId);
}

async function reportReplacement(videoId: number): Promise<void> {
  const [after] = await db().select({ yt: videos.youtubeVideoId, at: videos.publishAt, uploadError: videos.uploadError }).from(videos).where(eq(videos.id, videoId));
  if (isAwaitingUploadReconcile(after?.uploadError)) {
    const command = reconcileCommand({ videoId, youtubeId: YOUTUBE_RECONCILE_UNKNOWN_ID });
    throw new Error(`Video #${videoId} đã xoá bản cũ, bản mới chờ đối soát YouTube. Chạy workflow render với video_id = ${command}`);
  }

  if (!after?.yt) {
    throw new Error(`Video #${videoId} đã xoá bản cũ nhưng chưa đăng được bản mới: ${after?.uploadError ?? "không rõ lý do"}`);
  }

  console.log(`✔ #${videoId} đã thay: youtu.be/${after.yt} — công chiếu ${after.at?.toISOString()}`);
}
