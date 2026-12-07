// Lưu sẵn CTR/% xem TB/giữ chân 30 giây/1 phút của các video đã đăng gần nhất, chạy trong Vercel Cron
// /api/cron/daily — CÙNG MẪU với vidiq-stats.ts: đọc YouTube Analytics 1 lần/ngày rồi lưu vào app_settings,
// trang Phân tích chỉ đọc snapshot (không gọi Analytics theo từng video lúc mở trang).
//
// CTR/% xem TB của vidIQ (vidiq-stats.ts) chỉ phủ kênh `series.channel == "main"` (đã dừng từ 21/11) — 2 kênh
// đang chạy (lich-su, chuyen-doi) không có nguồn đó, nên đọc trực tiếp `videoStats()` (YouTube Analytics + Reporting
// của CHÍNH kênh) cho 2 kênh này thay vì phụ thuộc vidIQ.
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, chapters, series, videos } from "@/db/schema";
import { durationForYoutubeId, saveRetentionCurve } from "./retention-store";
import { retentionCurve, videoStats, type RetentionPoint } from "./youtube-analytics";

export const INSIGHTS_SNAPSHOT_KEY = "yt_video_insights";
/** Đủ cho mục "video đáng chú ý gần đây"; giới hạn số lượt gọi Analytics trong 1 lần chạy cron. */
const SYNCED_VIDEO_COUNT = 30;
const SECONDS_EARLY_RETENTION = 30;
const SECONDS_ONE_MINUTE = 60;
/** Cửa sổ CTR/% xem TB — CÙNG 1 khoảng cho cả 2 cột (nhãn cột phải khớp giá trị này, xem publication-analytics.tsx). */
export const CTR_WINDOW_DAYS = 28;
/** Chỉ 2 kênh đang hoạt động có nguồn CTR/% xem TB thật qua đường này — kênh "main" đã dừng, vidIQ (nếu bật lại) lo kênh đó. */
const CTR_SOURCE_CHANNELS = new Set(["lich-su", "chuyen-doi"]);
const PERCENT_SCALE = 100;

/** % người xem còn lại (0–100) tại mốc giây tuyệt đối, hoặc `null` nếu video ngắn hơn mốc đó hay chưa có điểm đo gần mốc. */
export function watchPercentAt(curve: RetentionPoint[], seconds: number, durationSec: number): number | null {
  if (durationSec <= seconds || !curve.length) return null;
  const target = seconds / durationSec;
  const nearest = curve.reduce((closest, point) => (Math.abs(point.ratio - target) < Math.abs(closest.ratio - target) ? point : closest));
  return Math.round(nearest.watch * PERCENT_SCALE);
}

export type VideoInsight = { sec30: number | null; sec60: number | null; ctr: number | null; avgViewPct: number | null; at: number };
export type VideoInsightsSnapshot = Record<string, VideoInsight>;

/** Đọc snapshot CTR/% xem TB/giữ chân đã đồng bộ sẵn (ghi bởi `syncVideoInsightsSnapshot` trong cron) — không gọi YouTube. */
export async function readVideoInsightsSnapshot(): Promise<VideoInsightsSnapshot> {
  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, INSIGHTS_SNAPSHOT_KEY));
  return (row?.value as VideoInsightsSnapshot | undefined) ?? {};
}

async function save(snapshot: VideoInsightsSnapshot) {
  await db().insert(appSettings).values({ key: INSIGHTS_SNAPSHOT_KEY, value: snapshot }).onConflictDoUpdate({ target: appSettings.key, set: { value: snapshot, updatedAt: new Date() } });
}

type SyncedVideo = { id: string; channel: string };

/** Một video YouTube có nhiều bản ghi `videos`; mỗi id chỉ đọc Analytics một lần trong lượt chạy. */
function uniqueByYoutubeId(rows: readonly { id: string | null; channel: string }[]): SyncedVideo[] {
  const seen = new Set<string>();
  return rows.flatMap((row) => {
    if (!row.id || seen.has(row.id)) return [];
    seen.add(row.id);
    return [{ id: row.id, channel: row.channel }];
  });
}

/**
 * Thời lượng lấy bằng truy vấn riêng theo đúng các id trong lô, KHÔNG dựa vào 30 dòng `recent`: bản ghi có
 * `duration_sec` có thể nằm ngoài 30 dòng mới nhất còn các dòng đó thì toàn null.
 */
async function readKnownDurations(youtubeIds: string[]) {
  if (!youtubeIds.length) return [];
  return db().select({ id: videos.youtubeVideoId, durationSec: videos.durationSec }).from(videos)
    .where(and(inArray(videos.youtubeVideoId, youtubeIds), isNotNull(videos.durationSec)));
}

/**
 * Đọc CTR/% xem TB/giữ chân 30s-1p cho các video đăng gần nhất và lưu vào snapshot — LƯU DẦN sau mỗi
 * video (không chờ hết lô) để một lượt cron chạm `maxDuration` vẫn giữ được phần đã đọc. Lỗi từng video
 * (thiếu quyền, chưa có báo cáo, quá giờ 1 lượt gọi — xem `FETCH_TIMEOUT_MS` trong youtube-analytics.ts)
 * chỉ bỏ qua video đó, không chặn các video còn lại. Không ném lỗi ra ngoài.
 *
 * `deadlineAt` (epoch ms, tuỳ chọn): thời lượng của CHÍNH vòng này không lường trước được (tới
 * `SYNCED_VIDEO_COUNT` video × 2 hàm Analytics/Reporting mỗi video) — hết hạn chót thì DỪNG ÊM trước khi
 * đọc video tiếp theo, không xử lý dở dang; số video đã làm/còn lại ghi rõ trong log trả về.
 */
export async function syncVideoInsightsSnapshot(deadlineAt?: number): Promise<string> {
  try {
    const recent = await db()
      .select({ id: videos.youtubeVideoId, channel: series.channel })
      .from(videos)
      .innerJoin(chapters, eq(chapters.id, videos.chapterId))
      .innerJoin(series, eq(series.id, chapters.seriesId))
      .where(isNotNull(videos.youtubeVideoId))
      .orderBy(desc(videos.id))
      .limit(SYNCED_VIDEO_COUNT);
    const synced = uniqueByYoutubeId(recent);
    const durationRows = await readKnownDurations(synced.map((video) => video.id));
    const snapshot = await readVideoInsightsSnapshot();
    let updated = 0;
    let stoppedEarlyAt = -1;
    for (const [index, video] of synced.entries()) {
      if (deadlineAt !== undefined && Date.now() >= deadlineAt) {
        stoppedEarlyAt = index;
        break;
      }
      const at = Date.now();
      const durationSec = durationForYoutubeId(durationRows, video.id);
      const curve = await retentionCurve(video.channel, video.id).catch(() => null);
      // Đường cong rỗng/null (thiếu quyền, video quá mới) không được ghi đè bản đã lưu của lượt trước.
      // Lỗi ghi đường cong của MỘT video không được chặn snapshot video đó lẫn các video sau (giống `.catch` của retentionCurve/videoStats).
      if (curve?.length && durationSec) await saveRetentionCurve(video.channel, video.id, { curve, durationSec, at }).catch(() => {});
      const stats = CTR_SOURCE_CHANNELS.has(video.channel) ? await videoStats(video.channel, video.id, CTR_WINDOW_DAYS).catch(() => null) : null;
      if (!curve?.length && !stats) continue;
      snapshot[video.id] = {
        sec30: curve?.length && durationSec ? watchPercentAt(curve, SECONDS_EARLY_RETENTION, durationSec) : null,
        sec60: curve?.length && durationSec ? watchPercentAt(curve, SECONDS_ONE_MINUTE, durationSec) : null,
        ctr: stats?.impressionsCtr ?? null,
        avgViewPct: stats?.avgViewPercentage ?? null,
        at,
      };
      updated++;
      // Lưu dần — 1 video treo/quá giờ giữa chừng không làm mất số đã đọc của các video trước trong CÙNG lượt chạy.
      await save(snapshot);
    }
    const remaining = stoppedEarlyAt === -1 ? 0 : synced.length - stoppedEarlyAt;
    const deadlineNote = remaining > 0 ? ` — dừng sớm vì hết hạn chót, còn ${remaining} video chưa làm (lượt sau tiếp tục)` : "";
    return `video insights: đã cập nhật ${updated}/${synced.length} video${deadlineNote}`;
  } catch (error) {
    return `video insights: lỗi — ${error instanceof Error ? error.message : error}`;
  }
}
