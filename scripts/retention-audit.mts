// In số liệu giữ chân + CTR của các video đã đăng (chạy trên GitHub: workflow audit.yml — cần SECRETS_KEY để giải mã token YouTube).
// Dùng để tìm giây khán giả bỏ đi trước khi sửa hook/tiêu đề/thumbnail. CLI: pnpm exec tsx scripts/retention-audit.mts [số video]
import { desc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { loadSecrets } from "@/lib/secrets";
import { retentionCurve, videoStats } from "@/lib/youtube-analytics";

const DEFAULT_VIDEO_COUNT = 25;
const STATS_DAYS = 90;
/** Mốc trên đường giữ chân (tỉ lệ độ dài video) — 1% ≈ 50 giây đầu của video 90 phút. */
const RETENTION_MARKS = [0.005, 0.01, 0.02, 0.05, 0.1, 0.25, 0.5];

// Key YouTube (client id/secret) dán trên web nằm trong DB, không phải secret GitHub.
await loadSecrets();
const videoCount = Number(process.argv[2] ?? DEFAULT_VIDEO_COUNT);
const published = await db()
  .select({ id: videos.id, youtubeId: videos.youtubeVideoId, meta: videos.meta, channel: series.channel, publishAt: videos.publishAt, durationSec: videos.durationSec })
  .from(videos)
  .innerJoin(chapters, eq(chapters.id, videos.chapterId))
  .innerJoin(series, eq(series.id, chapters.seriesId))
  .where(isNotNull(videos.youtubeVideoId))
  .orderBy(desc(videos.publishAt))
  .limit(videoCount);

const seen = new Set<string>();
for (const video of published) {
  if (!video.youtubeId || seen.has(video.youtubeId)) continue;
  seen.add(video.youtubeId);
  const stats = await videoStats(video.channel, video.youtubeId, STATS_DAYS).catch((e) => `lỗi: ${e instanceof Error ? e.message : e}`);
  const curve = await retentionCurve(video.channel, video.youtubeId).catch(() => null);
  const retention = Object.fromEntries(RETENTION_MARKS.map((mark) => [`${mark * 100}%`, curve?.find((point) => point.ratio >= mark)?.watch.toFixed(2) ?? "-"]));
  console.log(JSON.stringify({
    id: video.id,
    channel: video.channel,
    youtube: video.youtubeId,
    date: video.publishAt?.toISOString().slice(0, 10),
    minutes: video.durationSec ? Math.round(video.durationSec / 60) : null,
    title: video.meta?.title ?? null,
    stats,
    retention: curve ? retention : "chưa có (thiếu quyền hoặc báo cáo chưa sẵn)",
  }));
}
process.exit(0);
