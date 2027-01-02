/**
 * Dữ liệu cho Command Center (`/studio`) — gộp `crew_jobs`/`videos`/`app_settings` thành những gì trang cần
 * hiện: ai đang làm vai gì, hàng Chờ duyệt, nút thắt tuần, bản tin ngày. Phần gom dữ liệu thuần (không DB) tách
 * riêng để test được (`queries.test.ts`); phần còn lại gọi DB qua Drizzle, theo đúng khuôn `pipeline/crew.ts`.
 */
import { and, count, desc, eq, gte, like, or, sql } from "drizzle-orm";
import { staleRunningCutoff } from "./stale-jobs";
import { db } from "@/db";
import { appSettings, chapters, crewJobs, videos, series, type CrewJob } from "@/db/schema";
import { DAILY_BRIEF_KEY, recentJobsWithLeadTimeHistory } from "@/../pipeline/crew/daily-brief";
import { fetchKaggleGpuQuota } from "@/lib/kaggle-quota";
import { CREW_ROLE_IDS, type CrewRoleId } from "./roster";
import { aiQcSkipWarning, crewStats, type CrewRoleStats, type CrewStats } from "./stats";

const MS_PER_DAY = 86_400_000;

/** Số ngày đo tốc độ đoàn ở Command Center — cùng cửa sổ với bản tin ngày (spec §9). */
const STATS_WINDOW_DAYS = 7;
/** QC AI bị skip quá ngưỡng này trong `STATS_WINDOW_DAYS` ngày → cảnh báo đỏ (spec §8.2). */
const AI_QC_SKIP_WARNING_RATIO = 0.3;
/** Kaggle GPU tuần đã dùng quá tỉ lệ này → cảnh báo (spec §8.2: thứ tự ưu tiên quota, tránh hết GPU giữa job render). */
const KAGGLE_GPU_WARNING_RATIO = 0.7;
const PERCENT_SCALE = 100;
/** Hàng "Chờ duyệt" hiện tối đa bấy nhiêu video — tránh Command Center dài vô hạn khi tồn đọng nhiều. */
const AWAITING_APPROVAL_LIMIT = 20;
/** Hồ sơ vai hiện tối đa bấy nhiêu lượt việc gần nhất (spec §10). */
const ROLE_RECENT_JOBS_LIMIT = 20;

const QC_PREFIX = "QC: ";
/** Tiền tố `videos.error` ứng với quyết định QC (`qcSummaryText`) — dùng để lọc theo bucket mà không cần parse toàn chuỗi. */
const QC_DECISION_PREFIX: Record<"held" | "reject", string> = {
  held: `${QC_PREFIX}held`,
  reject: `${QC_PREFIX}reject`,
};

/** Video đang ở hàng Chờ duyệt — đủ để hiện 1 dòng + nút Duyệt/Trả về. */
export type VideoWithQc = { id: number; assetId: number | null; thumbnailId: number | null; title: string; channel: string; error: string; score: number | null };

/** Video giữ lại không tự đăng, tách riêng `held` (chưa quyết, có thể còn vòng sửa) và `reject` (QC từ chối hẳn) — spec §8.3/§8.4. */
export type HeldCounts = { held: number; reject: number };

export type CrewNow = {
  running: CrewJob[];
  queuedVideos: number;
  awaitingApproval: VideoWithQc[];
  held: HeldCounts;
  brief: string | null;
  stats: CrewStats;
  quotaWarnings: string[];
};

/**
 * Điểm QC trong `videos.error` dạng `"QC: <decision> — điểm 85 — ..."` (`qcSummaryText`) — `null` khi chưa chấm
 * được (`UNSCORED_LABEL` = "chưa chấm được") hoặc `error` không đúng khuôn.
 */
export function parseQcScoreFromError(error: string): number | null {
  const match = error.match(/điểm (\d+(?:[.,]\d+)?)/);
  if (!match) return null;
  return Number(match[1].replace(",", "."));
}

/**
 * Hàng Chờ duyệt sắp theo điểm QC tăng dần — video điểm thấp (gần ngưỡng trượt nhất) hoặc chưa chấm được
 * (coi như rủi ro nhất, xếp lên đầu) cần chủ kênh xem trước; video điểm cao hơn trong khoảng Chờ duyệt (80–89)
 * ít rủi ro hơn, xếp sau.
 */
export function sortAwaitingApproval(list: VideoWithQc[]): VideoWithQc[] {
  const rank = (v: VideoWithQc) => (v.score ?? -Infinity);
  return [...list].sort((a, b) => rank(a) - rank(b));
}

/** Lượt `crew_jobs` đang `running` — mỗi vai chỉ hiện lượt mới nhất (vai không chạy song song nhiều lượt cùng lúc trong thiết kế hiện tại). */
export function latestRunningByRole(jobs: CrewJob[]): CrewJob[] {
  const latest = new Map<CrewRoleId, CrewJob>();
  for (const job of jobs) {
    if (job.status !== "running") continue;
    const current = latest.get(job.role);
    if (!current || (job.startedAt && (!current.startedAt || job.startedAt > current.startedAt))) latest.set(job.role, job);
  }
  return CREW_ROLE_IDS.filter((role) => latest.has(role)).map((role) => latest.get(role) as CrewJob);
}

/**
 * Cảnh báo quota hiện ở đầu Command Center (spec §8.2/§9: thứ tự ưu tiên QC > Analyst > Colorist > Critic,
 * Kaggle ≤ 2 kernel GPU đồng thời/30h tuần). `kaggleUsedRatio` là `null` khi không đọc được số thật từ Kaggle
 * (thiếu `KAGGLE_API_TOKEN` — xem `src/lib/kaggle-quota.ts`) nên KHÔNG tạo cảnh báo (tránh báo sai vì thiếu dữ
 * liệu). Grok không có endpoint đọc quota còn lại (`src/lib/ai/grok.ts` chỉ có auth + vẽ ảnh) nên chưa thêm
 * được cảnh báo quota Grok — bỏ qua, không phải thiếu sót của hàm này.
 */
export function quotaWarningsOf(stats: CrewStats, kaggleUsedRatio: number | null): string[] {
  const warnings: string[] = [];
  if (stats.aiQcSkipRate > AI_QC_SKIP_WARNING_RATIO) {
    warnings.push(aiQcSkipWarning(stats, STATS_WINDOW_DAYS));
  }
  if (kaggleUsedRatio !== null && kaggleUsedRatio > KAGGLE_GPU_WARNING_RATIO) {
    warnings.push(`Kaggle GPU tuần này đã dùng ${(kaggleUsedRatio * PERCENT_SCALE).toFixed(0)}% — sắp hết, kiểm tra kernel đang chạy.`);
  }
  return warnings;
}

/** Tỉ lệ giờ GPU Kaggle đã dùng trong tuần — `null` khi không đọc được số thật (thiếu token), không suy ra từ ước tính để tránh cảnh báo sai. */
async function kaggleGpuUsedRatio(): Promise<number | null> {
  const quota = await fetchKaggleGpuQuota().catch(() => null);
  return quota && quota.totalSeconds > 0 ? quota.usedSeconds / quota.totalSeconds : null;
}

async function runningCrewJobs(): Promise<CrewJob[]> {
  return db().select().from(crewJobs).where(and(eq(crewJobs.status, "running"), gte(crewJobs.startedAt, staleRunningCutoff())));
}

async function queuedVideoCount(): Promise<number> {
  const [row] = await db().select({ n: count() }).from(videos).where(eq(videos.status, "queued"));
  return row?.n ?? 0;
}

type AwaitingRow = Pick<typeof videos.$inferSelect, "id" | "qc" | "assets" | "error"> & { title: string; channel: string };

function toAwaitingVideo({ qc, error, assets, ...video }: AwaitingRow): VideoWithQc {
  const failure = error ?? "";
  const assetId = assets["long.mp4"] ?? null;
  const thumbnailId = assets["thumbnail.jpg"] ?? null;
  const score = qc ? qc.score : parseQcScoreFromError(failure);

  return { ...video, assetId, thumbnailId, error: failure, score };
}

async function awaitingApprovalVideos(): Promise<VideoWithQc[]> {
  const rows = await db()
    .select({
      id: videos.id,
      title: chapters.title,
      channel: series.channel,
      error: videos.error,
      qc: videos.qc,
      assets: videos.assets,
    })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(or(eq(videos.status, "awaiting_approval"), and(eq(videos.status, "failed"), like(videos.error, "QC: approval%"))));

  const waiting = rows.map(toAwaitingVideo);
  const sorted = sortAwaitingApproval(waiting);

  return sorted.slice(0, AWAITING_APPROVAL_LIMIT);
}

/** Đếm `held` (giữ lại, có thể còn xem xét) và `reject` (QC từ chối hẳn) riêng — 1 câu SQL, không kéo hàng về rồi đếm trong JS. */
async function heldVideoCounts(): Promise<HeldCounts> {
  const [row] = await db()
    .select({
      held: sql<number>`count(*) filter (where
        (${videos.status} = 'held' and ${videos.qc}->>'decision' is distinct from 'reject')
        or (${videos.status} = 'failed' and ${videos.error} like ${`${QC_DECISION_PREFIX.held}%`})
      )`.mapWith(Number),
      reject: sql<number>`count(*) filter (where
        (${videos.status} = 'held' and ${videos.qc}->>'decision' = 'reject')
        or (${videos.status} = 'failed' and ${videos.error} like ${`${QC_DECISION_PREFIX.reject}%`})
      )`.mapWith(Number),
    })
    .from(videos);
  return row ?? { held: 0, reject: 0 };
}

type DailyBriefMark = { date: string; text: string };

async function latestDailyBrief(): Promise<string | null> {
  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, DAILY_BRIEF_KEY)).catch(() => []);
  const mark = row?.value as Partial<DailyBriefMark> | undefined;
  return typeof mark?.text === "string" ? mark.text : null;
}

/**
 * Dữ liệu Command Center (spec §10) — 4 khối: ai đang làm gì, hàng Chờ duyệt, nút thắt tuần, bản tin ngày.
 * `jobs` dùng `recentJobsWithLeadTimeHistory` (cùng hàm bản tin ngày dùng) — có giới hạn `WHERE startedAt >=
 * cutoff` cộng lịch sử đầy đủ của riêng các video vừa đăng trong tuần, không kéo cả bảng `crew_jobs`.
 */
export async function crewNow(): Promise<CrewNow> {
  const [running, queuedVideos, awaitingApproval, held, brief, jobs, kaggleRatio] = await Promise.all([
    runningCrewJobs(),
    queuedVideoCount(),
    awaitingApprovalVideos(),
    heldVideoCounts(),
    latestDailyBrief(),
    recentJobsWithLeadTimeHistory(STATS_WINDOW_DAYS),
    kaggleGpuUsedRatio(),
  ]);
  const stats = crewStats(jobs, STATS_WINDOW_DAYS);
  return { running: latestRunningByRole(running), queuedVideos, awaitingApproval, held, brief, stats, quotaWarnings: quotaWarningsOf(stats, kaggleRatio) };
}

/** 20 lượt `crew_jobs` gần nhất của một vai (hồ sơ `/studio/crew/[role]`) — mới nhất trước. */
export async function recentJobsForRole(role: CrewRoleId): Promise<CrewJob[]> {
  return db().select().from(crewJobs).where(eq(crewJobs.role, role)).orderBy(desc(crewJobs.id)).limit(ROLE_RECENT_JOBS_LIMIT);
}

/** Số liệu tốc độ (`crewStats`) của riêng một vai trong `STATS_WINDOW_DAYS` ngày — hồ sơ `/studio/crew/[role]`. */
export async function roleWeekStats(role: CrewRoleId): Promise<CrewRoleStats> {
  const cutoff = new Date(Date.now() - STATS_WINDOW_DAYS * MS_PER_DAY);
  const jobs = await db()
    .select()
    .from(crewJobs)
    .where(and(eq(crewJobs.role, role), gte(crewJobs.startedAt, cutoff)));
  return crewStats(jobs, STATS_WINDOW_DAYS).byRole[role];
}

/**
 * Dữ liệu nhẹ cho lưới Nhân sự AI (`/studio/crew`) — chỉ vai đang chạy + số liệu tốc độ 7 ngày, không kéo
 * theo hàng Chờ duyệt/bản tin ngày như `crewNow` (trang này không hiện 2 khối đó). `jobs` giới hạn
 * `startedAt >= cutoff` (7 ngày) — không mang lịch sử đầy đủ của video đăng trong tuần như `crewNow` vì trang
 * này không hiện `leadTimeHours`.
 */
export async function crewRosterOverview(): Promise<{ running: CrewJob[]; stats: CrewStats }> {
  const cutoff = new Date(Date.now() - STATS_WINDOW_DAYS * MS_PER_DAY);
  const [running, windowed] = await Promise.all([runningCrewJobs(), db().select().from(crewJobs).where(gte(crewJobs.startedAt, cutoff))]);
  return { running: latestRunningByRole(running), stats: crewStats(windowed, STATS_WINDOW_DAYS) };
}

/** Một dòng nhật ký hoạt động của đoàn phim (panel "Nhật ký AI" trên sơ đồ tổ chức). */
export type CrewActivity = { id: number; role: CrewRoleId; status: CrewJob["status"]; videoId: number | null; summary: string | null; at: string };

/** Các lượt crew mới nhất (mọi vai), mới trước — nhật ký trực tiếp cạnh sơ đồ `/studio/crew`. */
export async function recentCrewActivity(limit = 8): Promise<CrewActivity[]> {
  const rows = await db().select().from(crewJobs).orderBy(desc(crewJobs.id)).limit(limit);
  return rows.map((job) => ({
    id: job.id,
    role: job.role,
    status: job.status,
    videoId: job.videoId ?? null,
    summary: job.summary ?? null,
    at: (job.finishedAt ?? job.startedAt ?? new Date()).toISOString(),
  }));
}
