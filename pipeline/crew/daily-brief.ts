// Producer — bản tin ngày (spec §9): gộp `crewStats` (tốc độ đoàn 7 ngày) + video đăng hôm qua + số liệu Sổ
// kinh nghiệm, xin AI viết ≤ 12 dòng, gửi Telegram + lưu `app_settings["daily_brief"]`. Tối đa 1 bản tin/ngày
// (khoá theo ngày VN — `vnDay`); AI lỗi (hết quota…) thì dùng bản tin số liệu thô dựng bằng code (roster
// `fallback` của vai `producer`), không chặn job daily. File gọi I/O (DB, Telegram, AI) qua `deps` tiêm được —
// không phải policy/util thuần.
import { and, eq, gte, isNotNull, ne } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, chapters, crewJobs, crewLessons, series, videos, type CrewJob } from "@/db/schema";
import type { Route } from "@/lib/ai/routing";
import type { TextProvider } from "@/lib/ai/types";
import { crewRoutes, loadCrewOverrides } from "@/lib/crew/overrides";
import { crewStats, type CrewStats } from "@/lib/crew/stats";
import { notify as defaultNotify } from "@/lib/notify";
import { CrewRecorder } from "../crew";
import { vnDay } from "../episode-plan";

const MS_PER_DAY = 86_400_000;
/** Khoảng ngày đo tốc độ đoàn cho bản tin (spec §9: "điểm QC trung bình theo tuần"). */
const STATS_WINDOW_DAYS = 7;
/** QC AI bị skip quá ngưỡng này (spec §9/global-constraints) → cảnh báo đứng đầu bản tin. */
const AI_QC_SKIP_WARNING_RATIO = 0.3;
const PERCENT_SCALE = 100;
/** Bản tin ≤ 12 dòng (brief task-16) — gồm cả dòng cảnh báo nếu có. */
const BRIEF_MAX_LINES = 12;

export const DAILY_BRIEF_KEY = "daily_brief";

/** Producer không có AI riêng trong sổ nhân sự (`crewRoutes("producer")` luôn có `claude-cli`) — chuỗi này chỉ dùng khi ghi đè trên web xoá hết chuỗi AI của vai, tránh rơi về chuỗi viết truyện (ruling task-16). */
const FALLBACK_PRODUCER_ROUTES: Route[] = [
  { provider: "claude-cli", model: "" },
  { provider: "gemini", model: "" },
];

/** Video đã đăng hôm qua (theo ngày VN) — đủ để viết 1 dòng bản tin. */
export type PublishedVideoRow = { id: number; title: string; channel: string };

/** Số liệu Sổ kinh nghiệm hiện có — không có mốc đổi trạng thái trong schema `crew_lessons` nên chỉ đếm theo trạng thái hiện tại, không giới hạn theo ngày (xem TSDoc `defaultLessonsOverview`). */
export type LessonsOverview = { newRules: { role: string; channel: string; rule: string }[]; activeCount: number; retiredCount: number };

/** Phần phụ thuộc gọi I/O thật — tiêm được để test dùng bản giả, không chạm DB/Telegram/AI thật. */
export type DailyBriefDeps = {
  recentJobs: (days: number) => Promise<CrewJob[]>;
  publishedYesterday: () => Promise<PublishedVideoRow[]>;
  lessonsOverview: () => Promise<LessonsOverview>;
  lastBriefDay: () => Promise<string | null>;
  saveBrief: (day: string, text: string) => Promise<void>;
  notify: (text: string) => Promise<void>;
};

export type DailyBriefInput = { provider: TextProvider; recorder?: CrewRecorder; deps?: Partial<DailyBriefDeps> };

/** Điểm QC gần nhất (lượt `qc` đã xong, có điểm) của một video, đọc từ CÙNG dữ liệu `crewStats` đã dùng — không truy vấn DB lần hai. `null` = chưa chấm xong. */
function qcScoreOf(jobs: CrewJob[], videoId: number): number | null {
  const scored = jobs.filter((job): job is CrewJob & { finishedAt: Date; score: number } => job.videoId === videoId && job.role === "qc" && job.status === "done" && job.score != null && job.finishedAt != null);
  if (scored.length === 0) return null;
  return scored.reduce((latest, job) => (job.finishedAt > latest.finishedAt ? job : latest)).score;
}

function publishedLine(published: PublishedVideoRow[], jobs: CrewJob[]): string {
  if (published.length === 0) return "Video đăng hôm qua: không có.";
  const items = published.map((v) => `#${v.id} ${v.title} (${v.channel}, QC ${qcScoreOf(jobs, v.id) ?? "chưa chấm"})`);
  return `Video đăng hôm qua: ${items.join("; ")}.`;
}

function statsLines(stats: CrewStats): string[] {
  const lead = stats.leadTimeHours === null ? "chưa đủ dữ liệu" : `${stats.leadTimeHours.toFixed(1)}h`;
  return [
    `Nút thắt tuần (vai tổng thời gian lớn nhất): ${stats.bottleneck ?? "không rõ"}.`,
    `QC AI bị skip 7 ngày: ${(stats.aiQcSkipRate * PERCENT_SCALE).toFixed(0)}%.`,
    `Lead time duyệt chương → đăng: ${lead}.`,
  ];
}

function lessonsLine(overview: LessonsOverview): string {
  const newPart = overview.newRules.length === 0 ? "không có quy tắc mới" : `${overview.newRules.length} quy tắc mới (${overview.newRules.map((r) => `${r.role}: ${r.rule}`).join("; ")})`;
  return `Sổ kinh nghiệm: ${newPart}; đang giữ ${overview.activeCount} quy tắc active, đã gỡ ${overview.retiredCount}.`;
}

/** Bản tin dựng bằng số liệu thô (không qua AI) — dùng khi AI lỗi, đúng `fallback` của vai `producer` trong sổ nhân sự. */
function digestLines(stats: CrewStats, published: PublishedVideoRow[], jobs: CrewJob[], lessons: LessonsOverview): string[] {
  return [publishedLine(published, jobs), ...statsLines(stats), lessonsLine(lessons)];
}

/** Dòng cảnh báo đứng đầu bản tin khi QC AI bị skip quá ngưỡng (spec §9) — `null` khi dưới ngưỡng. */
function skipWarningLine(stats: CrewStats): string | null {
  if (stats.aiQcSkipRate <= AI_QC_SKIP_WARNING_RATIO) return null;
  return `⚠️ QC AI bị skip ${(stats.aiQcSkipRate * PERCENT_SCALE).toFixed(0)}% trong ${STATS_WINDOW_DAYS} ngày qua — kiểm tra quota Gemini.`;
}

/** Cảnh báo (nếu có) luôn ở dòng đầu, tổng không vượt `BRIEF_MAX_LINES`. */
function composeBriefText(bodyLines: string[], warning: string | null): string {
  const lines = warning ? [warning, ...bodyLines] : bodyLines;
  return lines.slice(0, BRIEF_MAX_LINES).join("\n");
}

function producerRoutes(overrides: Awaited<ReturnType<typeof loadCrewOverrides>>): Route[] {
  const routes = crewRoutes("producer", overrides);
  return routes.length > 0 ? routes : FALLBACK_PRODUCER_ROUTES;
}

type WriteBriefTextInput = { stats: CrewStats; published: PublishedVideoRow[]; jobs: CrewJob[]; lessons: LessonsOverview; provider: TextProvider };

/** Xin AI viết bản tin ≤ 12 dòng từ số liệu thật; AI lỗi (quota/mạng) thì dùng bản tin số liệu thô (không chặn job daily). */
async function writeBriefText(o: WriteBriefTextInput): Promise<string> {
  const digest = digestLines(o.stats, o.published, o.jobs, o.lessons);
  const warning = skipWarningLine(o.stats);
  try {
    const routes = producerRoutes(await loadCrewOverrides().catch(() => ({})));
    const text = await o.provider.generateText({
      system:
        "Bạn là Executive Producer của đoàn phim AI — viết bản tin ngày NGẮN (tối đa 12 dòng), tiếng Việt, cho chủ kênh đọc nhanh trên Telegram: video đăng hôm qua (tên, điểm QC), tốc độ đoàn tuần qua (nút thắt, QC AI bị skip, lead time), quy tắc Sổ kinh nghiệm mới/đang giữ/đã gỡ. Chỉ dùng số liệu đã cho, không suy diễn thêm. Không lời chào/kết, không markdown.",
      prompt: digest.join("\n"),
      routes,
      tier: "cheap",
    });
    const bodyLines = text.split("\n").map((line) => line.trim()).filter(Boolean);
    return composeBriefText(bodyLines.length > 0 ? bodyLines : digest, warning);
  } catch (e) {
    console.warn("⚠ Producer: AI viết bản tin lỗi, dùng bản tin số liệu thô:", e instanceof Error ? e.message : e);
    return composeBriefText(digest, warning);
  }
}

async function defaultRecentJobs(days: number): Promise<CrewJob[]> {
  const cutoff = new Date(Date.now() - days * MS_PER_DAY);
  return db().select().from(crewJobs).where(gte(crewJobs.startedAt, cutoff));
}

async function defaultPublishedYesterday(): Promise<PublishedVideoRow[]> {
  const yesterday = vnDay(new Date(Date.now() - MS_PER_DAY));
  const rows = await db()
    .select({ id: videos.id, title: chapters.title, channel: series.channel, publishAt: videos.publishAt })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(and(eq(videos.status, "published"), isNotNull(videos.publishAt)));
  return rows.filter((row) => row.publishAt && vnDay(row.publishAt) === yesterday).map((row) => ({ id: row.id, title: row.title, channel: row.channel }));
}

/**
 * Số liệu Sổ kinh nghiệm hiện có: quy tắc mới (status `trial`, tạo trong `STATS_WINDOW_DAYS` ngày) + tổng số
 * đang `active`/`retired`. `crew_lessons` không có mốc thời gian đổi trạng thái (chỉ có `createdAt` lúc tạo
 * `trial`), nên "đang giữ"/"đã gỡ" là TỔNG hiện có, không phải riêng phần đổi trong ngày — ghi rõ ở đây để
 * reviewer/chủ kênh không hiểu lầm thành "mới đổi hôm nay".
 */
async function defaultLessonsOverview(): Promise<LessonsOverview> {
  const cutoff = new Date(Date.now() - STATS_WINDOW_DAYS * MS_PER_DAY);
  const [trialRows, statusRows] = await Promise.all([
    db().select().from(crewLessons).where(and(eq(crewLessons.status, "trial"), gte(crewLessons.createdAt, cutoff))),
    db().select({ status: crewLessons.status }).from(crewLessons).where(ne(crewLessons.status, "trial")),
  ]);
  return {
    newRules: trialRows.map((row) => ({ role: row.role, channel: row.channel, rule: row.rule })),
    activeCount: statusRows.filter((row) => row.status === "active").length,
    retiredCount: statusRows.filter((row) => row.status === "retired").length,
  };
}

type DailyBriefMark = { date: string; text: string };

async function defaultLastBriefDay(): Promise<string | null> {
  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, DAILY_BRIEF_KEY)).catch(() => []);
  const mark = row?.value as Partial<DailyBriefMark> | undefined;
  return typeof mark?.date === "string" ? mark.date : null;
}

async function defaultSaveBrief(day: string, text: string): Promise<void> {
  const value: DailyBriefMark = { date: day, text };
  await db().insert(appSettings).values({ key: DAILY_BRIEF_KEY, value }).onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
}

function defaultDeps(): DailyBriefDeps {
  return {
    recentJobs: defaultRecentJobs,
    publishedYesterday: defaultPublishedYesterday,
    lessonsOverview: defaultLessonsOverview,
    lastBriefDay: defaultLastBriefDay,
    saveBrief: defaultSaveBrief,
    notify: defaultNotify,
  };
}

/**
 * Bản tin ngày của Producer (spec §9): tối đa 1 lần/ngày (khoá theo ngày VN). Lỗi ở BẤT KỲ bước nào (đọc DB,
 * AI, Telegram) chỉ cảnh báo — không bao giờ làm hỏng job daily (ruling task-16).
 */
export async function dailyBrief(o: DailyBriefInput): Promise<void> {
  const deps: DailyBriefDeps = { ...defaultDeps(), ...o.deps };
  const recorder = o.recorder ?? new CrewRecorder();
  const job = await recorder.start("producer", {});
  try {
    const today = vnDay();
    if ((await deps.lastBriefDay()) === today) {
      await job.skip(`Đã có bản tin ngày ${today} — tối đa 1 bản tin/ngày.`);
      return;
    }
    const [jobs, published, lessons] = await Promise.all([deps.recentJobs(STATS_WINDOW_DAYS), deps.publishedYesterday(), deps.lessonsOverview()]);
    const stats = crewStats(jobs, STATS_WINDOW_DAYS);
    const text = await writeBriefText({ stats, published, jobs, lessons, provider: o.provider });
    await deps.saveBrief(today, text);
    await deps.notify(text);
    await job.done({ summary: `Bản tin ngày ${today} — ${published.length} video đăng hôm qua`, output: { stats } });
  } catch (e) {
    await job.fail(e);
    console.warn("⚠ Producer: bản tin ngày lỗi, bỏ qua lượt này:", e instanceof Error ? e.message : e);
  }
}
