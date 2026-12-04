import { and, eq, isNotNull, or } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, chapters, series, videos } from "@/db/schema";
import { loadSecrets } from "@/lib/secrets";
import { historicalChannelReach, retentionCurve } from "@/lib/youtube-analytics";
import { youtubeIdFromUrl } from "@/lib/youtube-sync";

async function syncChannelReports(channel: string) {
  const published = await db().select({ id: videos.id, youtubeId: videos.youtubeVideoId, url: videos.youtubeUrl }).from(videos)
    .innerJoin(chapters, eq(videos.chapterId, chapters.id)).innerJoin(series, eq(chapters.seriesId, series.id))
    .where(and(eq(series.channel, channel), or(isNotNull(videos.youtubeVideoId), isNotNull(videos.youtubeUrl))));
  const sampleVideo = published.find(video => video.youtubeId);
  if (sampleVideo?.youtubeId) {
    try {
      const curve = await retentionCurve(channel, sampleVideo.youtubeId);
      console.log(channel, "video", sampleVideo.id, "điểm giữ chân:", curve?.length ?? "thiếu quyền");
    } catch (error) {
      console.warn(channel, "Giữ chân:", error instanceof Error ? error.message : "Lỗi đọc");
    }
  }
  const reach = await historicalChannelReach(channel);
  let matched = 0;
  for (const video of published) {
    const youtubeId = video.youtubeId ?? youtubeIdFromUrl(video.url);
    if (!youtubeId) continue;
    const measurement = reach.get(youtubeId);
    if (!measurement) continue;
    const sample = { impressions: measurement.impressions, ctrFraction: measurement.weightedCtr / measurement.impressions,
      youtubeId, channel, firstDay: measurement.firstDay, lastDay: measurement.lastDay, syncedAt: new Date().toISOString() };
    await db().insert(appSettings).values({ key: `yt_reach:${channel}:${youtubeId}`, value: sample })
      .onConflictDoUpdate({ target: appSettings.key, set: { value: sample, updatedAt: new Date() } });
    matched++;
  }
  console.log(channel, "video trong báo cáo Reach:", reach.size, "video đã khớp trong Studio:", matched);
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
