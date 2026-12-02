/**
 * Dữ liệu cho Command Center (`/studio`) — gộp `crew_jobs`/`videos`/`app_settings` thành những gì trang cần
 * hiện: ai đang làm vai gì, hàng Chờ duyệt, nút thắt tuần, bản tin ngày. Phần gom dữ liệu thuần (không DB) tách
 * riêng để test được (`queries.test.ts`); phần còn lại gọi DB qua Drizzle, theo đúng khuôn `pipeline/crew.ts`.
 *
 * "Chờ duyệt" tạm lấy từ `videos.status = "failed"` có `error` bắt đầu bằng `"QC: approval"` (định dạng
 * `qcSummaryText`, `pipeline/crew/qc-outcome.ts`) — Task 12 sẽ thêm trạng thái "chờ duyệt" thật vào enum
 * `video_status`; khi đó chỉ cần đổi lại truy vấn trong `awaitingApprovalVideos`, không đổi chữ ký `crewNow`.
 */
import { and, desc, eq, gte, like } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, chapters, crewJobs, series, videos, type CrewJob } from "@/db/schema";
import { DAILY_BRIEF_KEY } from "@/../pipeline/crew/daily-brief";
import { CREW_ROLE_IDS, type CrewRoleId } from "./roster";
import { crewStats, type CrewRoleStats, type CrewStats } from "./stats";

const MS_PER_DAY = 86_400_000;

/** Số ngày đo tốc độ đoàn ở Command Center — cùng cửa sổ với bản tin ngày (spec §9). */
const STATS_WINDOW_DAYS = 7;
/** QC AI bị skip quá ngưỡng này trong `STATS_WINDOW_DAYS` ngày → cảnh báo đỏ (spec §8.2). */
const AI_QC_SKIP_WARNING_RATIO = 0.3;
const PERCENT_SCALE = 100;
/** Hàng "Chờ duyệt" hiện tối đa bấy nhiêu video — tránh Command Center dài vô hạn khi tồn đọng nhiều. */
const AWAITING_APPROVAL_LIMIT = 20;
/** Hồ sơ vai hiện tối đa bấy nhiêu lượt việc gần nhất (spec §10). */
const ROLE_RECENT_JOBS_LIMIT = 20;

const QC_PREFIX = "QC: ";
/** Tiền tố `videos.error` ứng với quyết định QC (`qcSummaryText`) — dùng để lọc theo bucket mà không cần parse toàn chuỗi. */
const QC_DECISION_PREFIX: Record<"approval" | "held" | "reject", string> = {
  approval: `${QC_PREFIX}approval`,
  held: `${QC_PREFIX}held`,
  reject: `${QC_PREFIX}reject`,
};

/** Video đang ở hàng Chờ duyệt — đủ để hiện 1 dòng + nút Duyệt/Trả về. */
export type VideoWithQc = { id: number; title: string; channel: string; error: string; score: number | null };

export type CrewNow = {
  running: CrewJob[];
  queuedVideos: number;
  awaitingApproval: VideoWithQc[];
  held: number;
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

/** Cảnh báo quota hiện ở đầu Command Center — hiện tại chỉ có tỉ lệ QC AI bị skip quá ngưỡng (spec §8.2); chỗ gắn thêm cảnh báo quota khác sau này. */
export function quotaWarningsOf(stats: CrewStats): string[] {
  if (stats.aiQcSkipRate <= AI_QC_SKIP_WARNING_RATIO) return [];
  return [`QC AI bị skip ${(stats.aiQcSkipRate * PERCENT_SCALE).toFixed(0)}% trong ${STATS_WINDOW_DAYS} ngày qua — kiểm tra quota Gemini.`];
}

async function runningCrewJobs(): Promise<CrewJob[]> {
  return db().select().from(crewJobs).where(eq(crewJobs.status, "running"));
}

async function queuedVideoCount(): Promise<number> {
  const rows = await db().select({ id: videos.id }).from(videos).where(eq(videos.status, "queued"));
  return rows.length;
}

type VideoErrorRow = { id: number; title: string; channel: string; error: string | null };

async function videosByErrorPrefix(prefix: string): Promise<VideoErrorRow[]> {
  return db()
    .select({ id: videos.id, title: chapters.title, channel: series.channel, error: videos.error })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(and(eq(videos.status, "failed"), like(videos.error, `${prefix}%`)));
}

async function awaitingApprovalVideos(): Promise<VideoWithQc[]> {
  const rows = await videosByErrorPrefix(QC_DECISION_PREFIX.approval);
  const list = rows.map((row) => ({ id: row.id, title: row.title, channel: row.channel, error: row.error ?? "", score: parseQcScoreFromError(row.error ?? "") }));
  return sortAwaitingApproval(list).slice(0, AWAITING_APPROVAL_LIMIT);
}

async function heldVideoCount(): Promise<number> {
  const [held, rejected] = await Promise.all([videosByErrorPrefix(QC_DECISION_PREFIX.held), videosByErrorPrefix(QC_DECISION_PREFIX.reject)]);
  return held.length + rejected.length;
}

type DailyBriefMark = { date: string; text: string };

async function latestDailyBrief(): Promise<string | null> {
  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, DAILY_BRIEF_KEY)).catch(() => []);
  const mark = row?.value as Partial<DailyBriefMark> | undefined;
  return typeof mark?.text === "string" ? mark.text : null;
}

/** Dữ liệu Command Center (spec §10) — 4 khối: ai đang làm gì, hàng Chờ duyệt, nút thắt tuần, bản tin ngày. */
export async function crewNow(): Promise<CrewNow> {
  const [running, queuedVideos, awaitingApproval, held, brief, jobs] = await Promise.all([
    runningCrewJobs(),
    queuedVideoCount(),
    awaitingApprovalVideos(),
    heldVideoCount(),
    latestDailyBrief(),
    db().select().from(crewJobs),
  ]);
  const stats = crewStats(jobs, STATS_WINDOW_DAYS);
  return { running: latestRunningByRole(running), queuedVideos, awaitingApproval, held, brief, stats, quotaWarnings: quotaWarningsOf(stats) };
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
