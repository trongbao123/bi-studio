// Producer — bản tin ngày (spec §9): gộp `crewStats` (tốc độ đoàn 7 ngày) + video đăng hôm qua + số liệu Sổ
// kinh nghiệm, xin AI viết ≤ 12 dòng, gửi Telegram + lưu `app_settings["daily_brief"]`. Tối đa 1 bản tin/ngày
// (khoá theo ngày VN — `vnDay`); AI lỗi (hết quota…) thì dùng bản tin số liệu thô dựng bằng code (roster
// `fallback` của vai `producer`), không chặn job daily. File gọi I/O (DB, Telegram, AI) qua `deps` tiêm được —
// không phải policy/util thuần.
import { and, eq, gte, inArray, lt, ne } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, chapters, crewJobs, crewLessons, series, videos, type CrewJob } from "@/db/schema";
import type { Route } from "@/lib/ai/routing";
import type { TextProvider } from "@/lib/ai/types";
import { crewRoutes, loadCrewOverrides } from "@/lib/crew/overrides";
import { aiQcSkipWarning, crewStats, type CrewStats } from "@/lib/crew/stats";
import { escapeHtml, notify as defaultNotify } from "@/lib/notify";
import { CrewRecorder } from "../crew";
import { vnDay, VN_OFFSET_MS } from "../episode-plan";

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
  /** Trả `true` khi Telegram đã nhận tin — `dailyBrief` chỉ `saveBrief` (đánh dấu "đã gửi hôm nay") khi `true`, xem TSDoc `notify` (`src/lib/notify.ts`). */
  notify: (text: string) => Promise<boolean>;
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
    `QC AI bị skip 7 ngày: ${stats.aiQcSkipped}/${stats.aiQcSampled} lượt (${(stats.aiQcSkipRate * PERCENT_SCALE).toFixed(0)}%).`,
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
  return `⚠️ ${aiQcSkipWarning(stats, STATS_WINDOW_DAYS)}`;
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
      role: "producer",
      tier: "cheap",
    });
    const bodyLines = text.split("\n").map((line) => line.trim()).filter(Boolean);
    return composeBriefText(bodyLines.length > 0 ? bodyLines : digest, warning);
  } catch (e) {
    console.warn("⚠ Producer: AI viết bản tin lỗi, dùng bản tin số liệu thô:", e instanceof Error ? e.message : e);
    return composeBriefText(digest, warning);
  }
}

/** Mốc đầu/cuối (UTC) của một ngày VN (`YYYY-MM-DD`) — dùng để lọc theo giờ ngay trong câu SQL, không kéo hết bảng về rồi lọc trong JS. */
function vnDayRange(day: string): { start: Date; end: Date } {
  const start = new Date(Date.parse(`${day}T00:00:00.000Z`) - VN_OFFSET_MS);
  return { start, end: new Date(start.getTime() + MS_PER_DAY) };
}

/**
 * Lượt `crew_jobs` trong `days` ngày gần nhất (theo `startedAt`) + TOÀN BỘ lịch sử (không cắt theo `days`)
 * của những video có lượt `channel-manager` đăng xong TRONG khoảng đó — `crewStats.leadTimeHours` cần mốc
 * "lượt việc đầu tiên" của đúng những video này, có thể cũ hơn `days` ngày (review round 1: video sản xuất
 * lâu rồi mới đăng trong tuần không được cắt cụt lead time). Dùng chung cho bản tin ngày và Command Center
 * (`src/lib/crew/queries.ts:crewNow`) — truy vấn có giới hạn (`WHERE startedAt >= cutoff`), không kéo cả bảng.
 */
export async function recentJobsWithLeadTimeHistory(days: number): Promise<CrewJob[]> {
  const cutoff = new Date(Date.now() - days * MS_PER_DAY);
  const windowed = await db().select().from(crewJobs).where(gte(crewJobs.startedAt, cutoff));
  const publishedVideoIds = [...new Set(windowed.filter((job) => job.role === "channel-manager" && job.status === "done" && job.videoId != null).map((job) => job.videoId as number))];
  if (publishedVideoIds.length === 0) return windowed;
  const fullHistory = await db().select().from(crewJobs).where(inArray(crewJobs.videoId, publishedVideoIds));
  const byId = new Map<number, CrewJob>();
  for (const job of [...windowed, ...fullHistory]) byId.set(job.id, job);
  return [...byId.values()];
}

async function defaultPublishedYesterday(): Promise<PublishedVideoRow[]> {
  const { start, end } = vnDayRange(vnDay(new Date(Date.now() - MS_PER_DAY)));
  const rows = await db()
    .select({ id: videos.id, title: chapters.title, channel: series.channel })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(and(eq(videos.status, "published"), gte(videos.publishAt, start), lt(videos.publishAt, end)));
  return rows;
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
    recentJobs: recentJobsWithLeadTimeHistory,
    publishedYesterday: defaultPublishedYesterday,
    lessonsOverview: defaultLessonsOverview,
    lastBriefDay: defaultLastBriefDay,
    saveBrief: defaultSaveBrief,
    notify: defaultNotify,
  };
}

/**
 * Bản tin ngày của Producer (spec §9): tối đa 1 lần/ngày (khoá theo ngày VN) — kiểm tra NGAY ĐẦU, trước khi
 * mở lượt `crew_jobs(role="producer")`, để ngày đã có bản tin không để lại một lượt "skip" vô nghĩa mỗi lần
 * job daily chạy lại (review round 1). Lỗi ở BẤT KỲ bước nào (đọc DB, AI, Telegram) chỉ cảnh báo — không bao
 * giờ làm hỏng job daily (ruling task-16). Chỉ `saveBrief` (đánh dấu "đã gửi hôm nay") SAU KHI Telegram xác
 * nhận đã nhận tin (`deps.notify` trả `true`) — gửi thất bại thì để lượt sau thử lại, không đánh dấu "xong"
 * trong khi chủ kênh chưa nhận được gì (review round 1).
 */
export async function dailyBrief(o: DailyBriefInput): Promise<void> {
  const deps: DailyBriefDeps = { ...defaultDeps(), ...o.deps };
  const today = vnDay();
  if ((await deps.lastBriefDay().catch(() => null)) === today) return;

  const recorder = o.recorder ?? new CrewRecorder();
  const job = await recorder.start("producer", {});
  try {
    const [jobs, published, lessons] = await Promise.all([deps.recentJobs(STATS_WINDOW_DAYS), deps.publishedYesterday(), deps.lessonsOverview()]);
    const stats = crewStats(jobs, STATS_WINDOW_DAYS);
    const text = await writeBriefText({ stats, published, jobs, lessons, provider: o.provider });
    const sent = await deps.notify(escapeHtml(text));
    if (!sent) {
      await job.fail(new Error("Gửi Telegram thất bại (thiếu cấu hình hoặc lỗi gửi) — chưa lưu bản tin, thử lại lượt sau."));
      return;
    }
    await deps.saveBrief(today, text);
    await job.done({ summary: `Bản tin ngày ${today} — ${published.length} video đăng hôm qua`, output: { stats } });
  } catch (e) {
    await job.fail(e);
    console.warn("⚠ Producer: bản tin ngày lỗi, bỏ qua lượt này:", e instanceof Error ? e.message : e);
  }
}
