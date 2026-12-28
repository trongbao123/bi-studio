// Lưu sẵn CTR/% xem TB/giữ chân 30 giây/1 phút của các video đã đăng gần nhất, chạy trong Vercel Cron
// /api/cron/daily — CÙNG MẪU với vidiq-stats.ts: đọc YouTube Analytics 1 lần/ngày rồi lưu vào app_settings,
// trang Phân tích chỉ đọc snapshot (không gọi Analytics theo từng video lúc mở trang).
//
// CTR/% xem TB của vidIQ (vidiq-stats.ts) chỉ phủ kênh `series.channel == "main"` (đã dừng từ 21/11) — 2 kênh
// đang chạy (lich-su, chuyen-doi) không có nguồn đó, nên đọc trực tiếp `videoStats()` (YouTube Analytics + Reporting
// của CHÍNH kênh) cho 2 kênh này thay vì phụ thuộc vidIQ.
import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { ACTIVE_CHANNELS } from "./story-flow/channels";
import { DETECTIVE_CHANNEL_KEY } from "@/lib/detective/detective-story";
import { FOOTBALL_CHANNEL_KEY } from "@/lib/football/football-story";
import { MS_PER_DAY } from "./home/constants/home.constant";
import { db } from "@/db";
import { appSettings, chapters, series, videos } from "@/db/schema";
import { combinedHealth, COMBINED_CHANNEL } from "./channel-health";
import { earlyViewsWindow, isEarlyViewsDue } from "./home/early-views";
import { appendHealthHistory, sanitizeHealthHistory, type HealthHistory, type HealthMeasure } from "./home/health-history";
import { durationForYoutubeId, saveRetentionCurve } from "./retention-store";
import { retentionPercentAt } from "./retention-math";
import { needsReconnect } from "./youtube";
import { retentionCurve, videoStats, videoViewsBetween } from "./youtube-analytics";

export const INSIGHTS_SNAPSHOT_KEY = "yt_video_insights";
/** Đủ cho mục "video đáng chú ý gần đây"; giới hạn số lượt gọi Analytics trong 1 lần chạy cron. */
const SYNCED_VIDEO_COUNT = 30;
/** Mốc giữ chân "còn ở phút 2". */
const SECONDS_MINUTE_2 = 120;
/** Mốc giữ chân "còn ở phút 5". */
const SECONDS_MINUTE_5 = 300;
/** Cửa sổ CTR/% xem TB — CÙNG 1 khoảng cho cả 2 cột (nhãn hiển thị phải khớp giá trị này). */
export const CTR_WINDOW_DAYS = 28;
/** Chỉ kênh đang hoạt động có nguồn CTR/% xem TB thật qua đường này — kênh "main" đã dừng, vidIQ (nếu bật lại) lo kênh đó. */
const CTR_SOURCE_CHANNELS = new Set(["lich-su", "chuyen-doi", FOOTBALL_CHANNEL_KEY, DETECTIVE_CHANNEL_KEY]);

/** Số đo đã đồng bộ của một video YouTube trong snapshot insights. */
export type VideoInsight = {
  /** Kênh của video; `null` ở snapshot cũ chưa ghi kênh. */
  channel: string | null;
  /** Lượt xem trong cửa sổ `CTR_WINDOW_DAYS`. */
  views: number | null;
  /** Lượt hiển thị trong cửa sổ `CTR_WINDOW_DAYS`. */
  impressions: number | null;
  /** CTR (%) trong cửa sổ `CTR_WINDOW_DAYS`. */
  ctr: number | null;
  /** % xem trung bình trong cửa sổ `CTR_WINDOW_DAYS`. */
  avgViewPct: number | null;
  /** % người xem còn ở phút 2. */
  min2: number | null;
  /** % người xem còn ở phút 5. */
  min5: number | null;
  /** Mốc đồng bộ (epoch ms). */
  at: number;
};
/** Snapshot theo id video YouTube. */
export type VideoInsightsSnapshot = Record<string, VideoInsight>;

/** Số hữu hạn, còn lại `null`. */
function finiteOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Chuỗi, còn lại `null`. */
function stringOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

/** Đọc mềm một entry snapshot: field thiếu hoặc sai kiểu thành `null`; entry không phải object bị bỏ. */
function parseInsight(raw: unknown): VideoInsight | null {
  if (typeof raw !== "object" || raw === null) return null;

  const entry = raw as Record<string, unknown>;

  return {
    channel: stringOrNull(entry.channel),
    views: finiteOrNull(entry.views),
    impressions: finiteOrNull(entry.impressions),
    ctr: finiteOrNull(entry.ctr),
    avgViewPct: finiteOrNull(entry.avgViewPct),
    min2: finiteOrNull(entry.min2),
    min5: finiteOrNull(entry.min5),
    at: finiteOrNull(entry.at) ?? 0,
  };
}

/** Đọc snapshot CTR/% xem TB/giữ chân đã đồng bộ sẵn (ghi bởi `syncVideoInsightsSnapshot` trong cron) — không gọi YouTube. */
export async function readVideoInsightsSnapshot(): Promise<VideoInsightsSnapshot> {
  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, INSIGHTS_SNAPSHOT_KEY));
  const stored = row?.value;
  if (typeof stored !== "object" || stored === null) return {};

  const snapshot: VideoInsightsSnapshot = {};
  for (const [videoId, raw] of Object.entries(stored)) {
    const insight = parseInsight(raw);
    if (insight) snapshot[videoId] = insight;
  }

  return snapshot;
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
 * Đọc CTR/% xem TB/giữ chân phút 2/phút 5 cho các video đăng gần nhất và lưu vào snapshot — LƯU DẦN sau mỗi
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
        channel: video.channel,
        views: stats?.views ?? null,
        impressions: stats?.impressions ?? null,
        min2: curve?.length && durationSec ? retentionPercentAt(curve, SECONDS_MINUTE_2, durationSec) : null,
        min5: curve?.length && durationSec ? retentionPercentAt(curve, SECONDS_MINUTE_5, durationSec) : null,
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

/** Khoá `app_settings` lưu lịch sử CTR và giữ chân theo ngày để so với 7 ngày trước. */
export const HEALTH_HISTORY_KEY = "yt_channel_health_history";

/** Khoá `app_settings` lưu lượt xem trong 2 ngày lịch đầu của từng video đã đăng. */
export const FIRST_TWO_DAYS_KEY = "yt_views_first2d";

/** Lượt xem 2 ngày lịch đầu của một video. */
export type FirstTwoDayViews = {
  /** Số đêm liên tiếp Analytics chưa trả số; từ 3 thì bỏ qua video. */
  misses?: number;
  /** Khoá kênh của video. */
  channel: string;
  /** Giờ đăng, mili giây. */
  publishedAt: number;
  /** Lượt xem trong 2 ngày lịch đầu; null khi chưa đọc được. */
  views: number | null;
  /** Mốc đồng bộ, mili giây. */
  at: number;
};

/**
 * Giá trị JSON của một khoá `app_settings`.
 * @param key - khoá
 * @returns giá trị; undefined khi chưa có
 */
async function readSettingValue(key: string): Promise<unknown> {
  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, key));

  return row?.value;
}

/**
 * Đọc lịch sử CTR/giữ chân đã lưu; sai dạng thì coi như rỗng.
 * @returns lịch sử theo khoá nhóm kênh
 */
export async function readHealthHistory(): Promise<HealthHistory> {
  const stored = await readSettingValue(HEALTH_HISTORY_KEY);
  if (typeof stored !== "object" || stored === null) {
    return {};
  }

  return sanitizeHealthHistory(stored as HealthHistory);
}

/**
 * Một dòng lượt xem 2 ngày đầu đúng dạng.
 * @param raw - giá trị chưa tin cậy
 * @returns dòng hợp lệ; null khi sai dạng
 */
function parseFirstTwoDay(raw: unknown): FirstTwoDayViews | null {
  if (typeof raw !== "object" || raw === null) {
    return null;
  }

  const entry = raw as Record<string, unknown>;
  const { channel, publishedAt, views, at } = entry;
  const isViewsValid = views === null || typeof views === "number";
  const hasNumbers = typeof publishedAt === "number" && isViewsValid && typeof at === "number";
  if (typeof channel !== "string" || !hasNumbers) {
    return null;
  }

  const misses = typeof entry.misses === "number" ? entry.misses : 0;

  return { channel, publishedAt, views, at, misses };
}

/**
 * Đọc lượt xem 2 ngày đầu đã lưu; dòng sai dạng bị bỏ.
 * @returns lượt xem theo id video YouTube
 */
export async function readFirstTwoDayViews(): Promise<Record<string, FirstTwoDayViews>> {
  const stored = await readSettingValue(FIRST_TWO_DAYS_KEY);
  if (typeof stored !== "object" || stored === null) {
    return {};
  }

  const parsed = Object.entries(stored).map(([videoId, raw]) => [videoId, parseFirstTwoDay(raw)] as const);
  const valid = parsed.flatMap(([videoId, entry]) => (entry ? [[videoId, entry] as const] : []));

  return Object.fromEntries(valid);
}

/** Điều kiện chỉ lấy video dài: không phải Short và không phải bản gộp. */
const LONG_VIDEO_ONLY = sql`${videos.meta}->'shortClip' is null and ${videos.meta}->'compilation' is null`;

/** Tuỳ chọn đọc lượt xem sớm; mặc định là lượt cron hằng đêm. */
export interface EarlyViewsOptions {
  /** Số video đọc tối đa mỗi lượt. */
  perRun?: number;
  /** Chỉ lấy video đăng trong chừng này ngày gần nhất (nạp bù video cũ). */
  maxAgeDays?: number;
  /** Chỉ liệt kê video sẽ đọc, không gọi Analytics và không ghi. */
  dryRun?: boolean;
}

/** Số đêm hụt liên tiếp thì bỏ qua video. */
const EARLY_VIEWS_MAX_MISSES = 3;

/** Số video đọc lượt xem sớm tối đa mỗi lượt cron. */
const EARLY_VIEWS_PER_RUN = 6;

/** Các nhóm kênh ghi lịch sử health: cả hai kênh và từng kênh. */
const HEALTH_GROUPS: readonly string[] = ACTIVE_CHANNELS;

/**
 * Ghi CTR/giữ chân hôm nay vào lịch sử để so với 7 ngày trước; không bao giờ ném lỗi.
 * @param now - bây giờ
 * @returns một dòng log
 */
export async function syncHealthHistory(now: Date): Promise<string> {
  try {
    const snapshot = await readVideoInsightsSnapshot();
    const history = await readHealthHistory();
    const nowMs = now.getTime();
    const measures: Record<string, HealthMeasure> = { [COMBINED_CHANNEL]: combinedHealth(snapshot, [...HEALTH_GROUPS], nowMs) };
    for (const channel of HEALTH_GROUPS) {
      measures[channel] = combinedHealth(snapshot, [channel], nowMs);
    }

    const next = appendHealthHistory(history, measures, nowMs);
    await db().insert(appSettings).values({ key: HEALTH_HISTORY_KEY, value: next }).onConflictDoUpdate({ target: appSettings.key, set: { value: next, updatedAt: new Date() } });

    const groupCount = Object.keys(measures).length;
    const written = `lịch sử health: đã ghi ${groupCount} nhóm`;

    return written;
  } catch (error) {
    const reason = error instanceof Error ? error.message : error;
    const failed = `lịch sử health: lỗi — ${reason}`;

    return failed;
  }
}

/**
 * Đọc lượt xem 2 ngày lịch đầu của tối đa 6 video đã đủ hạn mà chưa có số; dừng im khi quá hạn chót; không bao giờ ném lỗi.
 * @param deadlineAt - hạn chót (epoch ms)
 * @param options - số video mỗi lượt và tuổi tối đa của video (mặc định: lượt cron hằng đêm)
 * @returns một dòng log
 */
export async function syncEarlyViews(deadlineAt: number, options: EarlyViewsOptions = {}): Promise<string> {
  try {
    const stored = await readFirstTwoDayViews();
    const now = new Date();
    const rows = await db()
      .select({ id: videos.youtubeVideoId, channel: series.channel, publishAt: videos.publishAt })
      .from(videos)
      .innerJoin(chapters, eq(chapters.id, videos.chapterId))
      .innerJoin(series, eq(series.id, chapters.seriesId))
      .where(and(isNotNull(videos.youtubeVideoId), isNotNull(videos.publishAt), LONG_VIDEO_ONLY))
      .orderBy(desc(videos.publishAt))
      .limit(SYNCED_VIDEO_COUNT * 2);
    const oldestMs = now.getTime() - (options.maxAgeDays ?? Number.POSITIVE_INFINITY) * MS_PER_DAY;
    const isDue = (row: (typeof rows)[number]) => {
      const hasIds = row.id !== null && row.publishAt !== null;
      const existing = stored[row.id ?? ""];
      const hasViews = typeof existing?.views === "number";
      const isSettled = hasViews || (existing?.misses ?? 0) >= EARLY_VIEWS_MAX_MISSES;
      const isInRange = row.publishAt !== null && row.publishAt.getTime() >= oldestMs;

      return hasIds && !isSettled && isInRange && isEarlyViewsDue(row.publishAt ?? now, now);
    };
    const perRun = options.perRun ?? EARLY_VIEWS_PER_RUN;
    const due = rows.filter(isDue);
    if (options.dryRun) {
      const dryLog = `lượt xem sớm (chạy thử): ${Math.min(due.length, perRun)} video sẽ đọc trên ${due.length} video đủ hạn`;

      return dryLog;
    }

    let saved = 0;
    const reconnectCache = new Map<string, boolean>();
    for (const row of due.slice(0, perRun)) {
      const isPastDeadline = Date.now() >= deadlineAt;
      if (isPastDeadline) {
        break;
      }

      if (!reconnectCache.has(row.channel)) {
        reconnectCache.set(row.channel, await needsReconnect(row.channel).catch(() => false));
      }

      if (reconnectCache.get(row.channel)) {
        continue;
      }

      if (row.id === null || row.publishAt === null) {
        continue;
      }

      const window = earlyViewsWindow(row.publishAt);
      let views: number | null;
      try {
        views = await videoViewsBetween(row.channel, row.id, window);
      } catch (error) {
        console.warn(`lượt xem sớm · video ${row.id} lỗi (không tính là hụt)`, error);
        continue;
      }

      const misses = views === null ? (stored[row.id]?.misses ?? 0) + 1 : 0;
      stored[row.id] = { channel: row.channel, publishedAt: row.publishAt.getTime(), views, at: Date.now(), misses };
      saved += views === null ? 0 : 1;
    }

    await db().insert(appSettings).values({ key: FIRST_TWO_DAYS_KEY, value: stored }).onConflictDoUpdate({ target: appSettings.key, set: { value: stored, updatedAt: new Date() } });

    const attempted = Math.min(due.length, perRun);
    const done = `lượt xem sớm: đã đọc ${saved}/${attempted} video`;

    return done;
  } catch (error) {
    const reason = error instanceof Error ? error.message : error;
    const failed = `lượt xem sớm: lỗi — ${reason}`;

    return failed;
  }
}
