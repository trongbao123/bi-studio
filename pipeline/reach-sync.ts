import { and, eq, isNotNull, or } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, chapters, series, videos } from "@/db/schema";
import { loadSecrets } from "@/lib/secrets";
import { enableThumbnailReports, publishedThumbnailReach, retentionCurve } from "@/lib/youtube-analytics";
import { youtubeIdFromUrl } from "@/lib/youtube-sync";

async function syncChannelReports(channel: string) {
  const published = await db().select({ id: videos.id, youtubeId: videos.youtubeVideoId, url: videos.youtubeUrl }).from(videos)
    .innerJoin(chapters, eq(videos.chapterId, chapters.id)).innerJoin(series, eq(chapters.seriesId, series.id))
    .where(and(eq(series.channel, channel), or(isNotNull(videos.youtubeVideoId), isNotNull(videos.youtubeUrl))));
  let reachAvailable = false;
  try {
    reachAvailable = Boolean(await enableThumbnailReports(channel));
    console.log(channel, "Job Reach:", reachAvailable);
  } catch (error) {
    console.error(channel, "Reach:", error instanceof Error ? error.message : "Lỗi đọc");
    process.exitCode = 1;
  }
  for (const video of published) {
    const youtubeId = video.youtubeId ?? youtubeIdFromUrl(video.url);
    if (!youtubeId) continue;
    const curve = await retentionCurve(channel, youtubeId);
    const reach = reachAvailable ? await publishedThumbnailReach(channel, youtubeId) : null;
    console.log(channel, video.id, "điểm giữ chân:", curve?.length ?? "thiếu quyền", "Reach:", reach ?? "chưa có số đo");
    if (!reach) continue;
    const sample = { ...reach, youtubeId, channel, measuredAt: new Date().toISOString() };
    await db().insert(appSettings).values({ key: `yt_reach:${channel}:${youtubeId}`, value: sample })
      .onConflictDoUpdate({ target: appSettings.key, set: { value: sample, updatedAt: new Date() } });
  }
}

async function run() {
  await loadSecrets();
  for (const channel of ["lich-su", "chuyen-doi"]) {
    try {
      await syncChannelReports(channel);
    } catch (error) {
      console.error(channel, error instanceof Error ? error.message : "Lỗi báo cáo");
      process.exitCode = 1;
    }
  }
}

void run();
