import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { isDetectiveStory } from "@/lib/detective/detective-story";
import { loadSecrets } from "@/lib/secrets";
import { accessToken, getYoutubeAuth, updateYoutubeSnippet } from "@/lib/youtube";
import { downloadReleaseAsset } from "./release";
import { setThumbnail } from "./youtube";

const THUMBNAIL_ASSET = "thumbnail.jpg";

/**
 * Đưa tiêu đề, mô tả, thẻ và ảnh bìa đang lưu của một video trinh thám đã đăng lên YouTube.
 * Tải ảnh bìa trước khi sửa chữ để lỗi tải không làm chữ và ảnh lệch nhau.
 * @param videoId - mã video trên web
 * @throws Error khi video không thuộc kênh trinh thám, chưa lên YouTube hoặc thiếu ảnh bìa
 */
export async function refreshDetectivePublication(videoId: number): Promise<void> {
  await loadSecrets(true);

  const columns = { channel: series.channel, genre: series.genre, youtubeVideoId: videos.youtubeVideoId, meta: videos.meta, assets: videos.assets };
  const [video] = await db().select(columns).from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(eq(videos.id, videoId));
  if (!video || !isDetectiveStory(video)) {
    throw new Error(`Video #${videoId} không thuộc kênh trinh thám.`);
  }

  const { youtubeVideoId, meta } = video;
  const thumbnailId = video.assets[THUMBNAIL_ASSET];
  const isPublished = youtubeVideoId && meta;
  if (!isPublished || !thumbnailId) {
    throw new Error(`Video #${videoId} chưa lên YouTube hoặc thiếu ảnh bìa.`);
  }

  const auth = await getYoutubeAuth(video.channel);
  if (!auth) {
    throw new Error(`Video #${videoId}: kênh chưa kết nối YouTube.`);
  }

  const dir = await mkdtemp(path.join(tmpdir(), `detective-refresh-${videoId}-`));
  try {
    const thumbnail = path.join(dir, THUMBNAIL_ASSET);
    await downloadReleaseAsset(thumbnailId, thumbnail);

    const { title, description, tags } = meta;
    await updateYoutubeSnippet(youtubeVideoId, { title, description, tags });

    const token = await accessToken(auth.refreshToken);
    await setThumbnail(token, youtubeVideoId, thumbnail);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }

  console.log(`Đã cập nhật chữ và ảnh bìa video #${videoId}: youtu.be/${youtubeVideoId}`);
}
