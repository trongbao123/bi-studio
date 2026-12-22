import postgres from "postgres";
import { insightsBySeries, type SeriesVideoRef } from "@/app/stories/shelf-view";
import { INSIGHTS_SNAPSHOT_KEY } from "@/lib/video-insights-snapshot";
import type { VideoInsightsSnapshot } from "@/lib/video-insights-snapshot";

/** Mã thoát khi có bộ truyện hiện được số liệu YouTube (reach đạt). */
const EXIT_REACHED = 0;

/** Mã thoát khi không bộ nào có số (reach trượt). */
const EXIT_EMPTY = 1;

/** Mã thoát BLOCKED theo quy ước reach-checks khi thiếu nguồn dữ liệu. */
const EXIT_BLOCKED = 77;

/** Chuỗi kết nối cùng thứ tự ưu tiên với `src/db/index.ts`; chỉ đọc từ env, không in ra. */
const connectionUrl = process.env.DB_URL ?? process.env.DATABASE_URL ?? "";

if (!connectionUrl) {
  console.log("BLOCKED: thiếu DB_URL/DATABASE_URL (DB prod chỉ đọc)");
  process.exit(EXIT_BLOCKED);
}

/** Kết nối một-kết-nối cho transaction READ ONLY (postgres-js chỉ cho `begin` khi `max: 1`). */
const client = postgres(connectionUrl, { max: 1, prepare: false, ssl: "require" });

/** Video đã có id YouTube kèm bộ truyện, và snapshot insights; transaction READ ONLY nên DB từ chối mọi câu ghi. */
const data = await client
  .begin("read only", async transaction => {
    const videoRows = await transaction<{ seriesId: number; youtubeVideoId: string }[]>`
      select c.series_id as "seriesId", v.youtube_video_id as "youtubeVideoId"
      from videos v join chapters c on c.id = v.chapter_id
      where v.youtube_video_id is not null`;
    const [snapshotRow] = await transaction<{ value: Record<string, Partial<VideoInsightsSnapshot[string]>> | null }[]>`
      select value from app_settings where key = ${INSIGHTS_SNAPSHOT_KEY}`;
    const totalSeries = await transaction<{ total: number }[]>`select count(*)::int as total from series`;

    return { videoRows, snapshotValue: snapshotRow?.value ?? {}, total: totalSeries[0]?.total ?? 0 };
  })
  .finally(() => client.end());

/**
 * Chuẩn hoá một entry snapshot: trường thiếu là null, giống bộ đọc `readVideoInsightsSnapshot`.
 * @param raw - entry thô từ app_settings
 * @returns entry đủ trường
 */
function normalizeInsight(raw: Partial<VideoInsightsSnapshot[string]>): VideoInsightsSnapshot[string] {
  return {
    channel: raw.channel ?? null, views: raw.views ?? null, impressions: raw.impressions ?? null, ctr: raw.ctr ?? null,
    avgViewPct: raw.avgViewPct ?? null, min2: raw.min2 ?? null, min5: raw.min5 ?? null, at: raw.at ?? 0,
  };
}

/** Cặp id YouTube và entry đã chuẩn hoá. */
const normalizedEntries = Object.entries(data.snapshotValue).map(([youtubeId, raw]): [string, VideoInsightsSnapshot[string]] => [youtubeId, normalizeInsight(raw)]);

/** Snapshot chuẩn hoá theo id YouTube. */
const snapshot: VideoInsightsSnapshot = Object.fromEntries(normalizedEntries);

/** Video đã đăng của từng bộ. */
const refs: SeriesVideoRef[] = data.videoRows;

/** Số bộ truyện có lượt xem trong snapshot. */
const reached = insightsBySeries(refs, snapshot).size;

/** Mã thoát theo kết quả đếm. */
const exitCode = reached > 0 ? EXIT_REACHED : EXIT_EMPTY;

console.log(`REACH_COUNT=${reached} TOTAL=${data.total} SOURCE=prod-ro`);
process.exit(exitCode);
