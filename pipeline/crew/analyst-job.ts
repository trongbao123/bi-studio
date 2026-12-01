// Analyst (spec §9): video đăng ≥ 48h chưa phân tích → đọc đường giữ chân YouTube Analytics, tìm điểm rơi,
// ánh xạ về EDL đã dựng, xin AI viết nhận định + đề xuất ≤ 1 quy tắc có bằng chứng cho Sổ kinh nghiệm
// (`crew_lessons`, trạng thái `trial`), rồi đánh giá các quy tắc đang `trial` đã đủ (hoặc quá hạn) mẫu.
// File gọi I/O (DB, YouTube Analytics, AI) qua `deps` tiêm được — không phải policy/util thuần.
//
// Ghi chú phạm vi: shot đạo diễn (`DirectorShot`, có giây bắt đầu/kết thúc) chỉ sống trong bộ nhớ lúc render,
// KHÔNG được lưu lại sau khi render xong (render dir là ephemeral trên GitHub runner, `crew_jobs.director`
// cũng chỉ ghi `summary`, không ghi `output`). Vì vậy sau render, `shotAt` luôn nhận `shots: []` và trả `null`
// ("shot unknown") — đúng theo nhánh dự phòng mà task đã chốt: không định vị được shot thì tả bằng mốc giây.
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, crewJobs, crewLessons, series, videos, type CrewLesson, type CrewLessonMetric } from "@/db/schema";
import type { TextProvider } from "@/lib/ai/types";
import { evaluateLesson, findDrops, shotAt, trialSize, type RetentionDrop } from "@/lib/crew/analyst";
import type { ChannelId } from "@/lib/crew/channel-style";
import { edlSchema, type DirectorShot, type Edl, type EdlShot } from "@/lib/crew/edl";
import { crewRoutes, loadCrewOverrides } from "@/lib/crew/overrides";
import { CREW_ROLE_IDS, type CrewRoleId } from "@/lib/crew/roster";
import { retentionCurve as defaultRetentionCurve, type RetentionPoint } from "@/lib/youtube-analytics";
import { CrewRecorder, type CrewJobCtx } from "../crew";
import { z } from "zod";

/** Video đủ dữ liệu để Analyst đọc: đã có mã YouTube + thời lượng + mốc đăng. */
export type AnalystVideoRow = { id: number; youtubeVideoId: string; durationSec: number; publishAt: Date };

/** EDL đã dựng cho video + shot đạo diễn tương ứng (xem ghi chú phạm vi đầu file — `shots` luôn rỗng trong triển khai mặc định). */
export type AnalystEdl = { edl: Edl; shots: DirectorShot[] };

/** Quy tắc mới đề xuất, chưa có id (DB tự sinh khi `insertLesson`). */
export type NewLessonInput = { role: CrewRoleId; channel: ChannelId; rule: string; evidence: unknown };
export type LessonStatusPatch = { status: "active" | "retired"; reason: string; metricBefore: CrewLessonMetric; metricAfter: CrewLessonMetric };

/** Phần phụ thuộc gọi I/O thật — tiêm được để test dùng bản giả, không chạm DB/AI thật. */
export type AnalystDeps = {
  /** Mọi video của kênh đã có mã YouTube + ngày đăng, theo thứ tự đăng tăng dần. */
  channelVideos: (channel: ChannelId) => Promise<AnalystVideoRow[]>;
  /** Id các video kênh đã có lượt `crew_jobs(role="analyst")` (đã phân tích, kể cả lỗi/bỏ qua). */
  analyzedVideoIds: (channel: ChannelId) => Promise<Set<number>>;
  /** EDL dựng video này, đọc từ `crew_jobs.output` của lượt `film-editor` đã `done` gần nhất; `null` = không có/không đọc được. */
  filmEditorEdl: (videoId: number) => Promise<AnalystEdl | null>;
  /** Đường giữ chân video — xem `retentionCurve` (`src/lib/youtube-analytics.ts`); `null` = thiếu quyền, bỏ qua video đó. */
  retentionCurve: (channel: ChannelId, youtubeVideoId: string) => Promise<RetentionPoint[] | null>;
  /** Quy tắc đang `trial` của kênh (mọi vai). */
  trialLessons: (channel: ChannelId) => Promise<CrewLesson[]>;
  /** Số quy tắc `active` hiện có của một vai/kênh — chặn vượt M=5 (ràng buộc chung). */
  activeLessonCount: (role: CrewRoleId, channel: ChannelId) => Promise<number>;
  /** Lưu quy tắc mới, mặc định `trial`. */
  insertLesson: (lesson: NewLessonInput) => Promise<void>;
  /** Chuyển trạng thái quy tắc trial sang `active`/`retired` kèm lý do + số đo trước/sau. */
  updateLessonStatus: (id: number, patch: LessonStatusPatch) => Promise<void>;
  /** Gắn thêm 1 video vào danh sách video dùng đánh giá quy tắc trial (`crew_lessons.trial_video_ids`). */
  appendTrialVideo: (lessonId: number, videoId: number) => Promise<void>;
  provider: TextProvider;
  recorder: CrewRecorder;
};

const HOURS_TO_MS = 3_600_000;
const HOURS_PER_DAY = 24;
const ANALYSIS_DELAY_HOURS = 48;
/** Video đăng ≥ 48h mới đủ dữ liệu giữ chân ổn định để phân tích (spec §9). */
const ANALYSIS_DELAY_MS = ANALYSIS_DELAY_HOURS * HOURS_TO_MS;
const TRIAL_SIZE_LOOKBACK_DAYS = 14;
const DAYS_14_MS = TRIAL_SIZE_LOOKBACK_DAYS * HOURS_PER_DAY * HOURS_TO_MS;
/** Số điểm rơi gửi AI đọc mỗi video — đủ để thấy mẫu, không làm prompt dài. */
const DROPS_PER_VIDEO = 3;
/** 1 video đạt điểm rơi ≥ ngưỡng này (15 điểm % giữ chân trong 5% thời lượng) coi là bằng chứng đủ để đề xuất quy tắc một mình (spec §9: "1 video có điểm rơi > ngưỡng"). */
const SINGLE_VIDEO_DROP_EVIDENCE = 0.15;
/** Tối đa M=5 quy tắc `active` mỗi vai (ràng buộc chung) — giữ prompt các vai gọn. */
const MAX_ACTIVE_LESSONS_PER_ROLE = 5;
const RETENTION_PERCENT_SCALE = 100;
const RETENTION_30S_MARK = 30;

const average = (values: number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;

/** Giữ chân tại giây 30 (điểm `ratio` gần `30/durationSec` nhất trên đường cong), theo % — metric chuẩn để so trial/baseline (spec §9). */
function retention30sPercent(curve: RetentionPoint[], durationSec: number): number | null {
  if (durationSec <= 0 || curve.length === 0) return null;
  const targetRatio = Math.min(1, RETENTION_30S_MARK / durationSec);
  const closest = curve.reduce((best, point) => (Math.abs(point.ratio - targetRatio) < Math.abs(best.ratio - targetRatio) ? point : best));
  return closest.watch * RETENTION_PERCENT_SCALE;
}

async function retentionAt30sFor(channel: ChannelId, video: AnalystVideoRow, deps: AnalystDeps): Promise<number | null> {
  const curve = await deps.retentionCurve(channel, video.youtubeVideoId);
  return curve ? retention30sPercent(curve, video.durationSec) : null;
}

/** Giữ chân 30s của các video trong `rows`, bỏ video không đọc được (thiếu quyền/chưa có report). */
async function retention30sMetrics(channel: ChannelId, rows: AnalystVideoRow[], deps: AnalystDeps): Promise<number[]> {
  const values = await Promise.all(rows.map((row) => retentionAt30sFor(channel, row, deps)));
  return values.filter((value): value is number => value !== null);
}

function evidenceLine(drop: RetentionDrop, shot: EdlShot | null): string {
  const base = `giây ${Math.round(drop.at)}, giữ chân giảm ${(drop.drop * RETENTION_PERCENT_SCALE).toFixed(0)} điểm %`;
  return shot ? `${base} — shot cảm xúc=${shot.emotion}, nhịp=${shot.pace}, tông màu=${shot.grade}` : `${base} (không xác định được shot, chỉ theo mốc giây)`;
}

const analystResultSchema = z.object({
  insight: z.string(),
  rule: z
    .object({ role: z.string(), rule: z.string() })
    .nullable()
    .optional()
    .default(null),
});

type ProposeLessonInput = { channel: ChannelId; video: AnalystVideoRow; drop: RetentionDrop; shot: EdlShot | null; deps: AnalystDeps };

/** Xin AI viết nhận định + đề xuất ≤ 1 quy tắc cho điểm rơi lớn nhất; `null` nếu AI không đề xuất, vai không hợp lệ, hoặc vai đó đã đạt M=5 active. */
async function proposeLesson(o: ProposeLessonInput): Promise<NewLessonInput | null> {
  const { channel, video, drop, shot, deps } = o;
  const routes = crewRoutes("analyst", await loadCrewOverrides().catch(() => ({})));
  let aiResult: z.infer<typeof analystResultSchema>;
  try {
    aiResult = await deps.provider.generateJson({
      system:
        "Bạn là Analyst của đoàn phim AI — đọc số liệu giữ chân YouTube, tìm nguyên nhân khán giả rời đi, đề xuất quy tắc làm được cho một vai (writer/director/film-editor/sound/music/subtitles/graphic/colorist/seo…). Chỉ đề xuất khi CÓ căn cứ rõ; không chắc thì để \"rule\" là null.",
      prompt: `Kênh ${channel}, video #${video.id} (youtube ${video.youtubeVideoId}). Điểm rơi giữ chân lớn nhất: ${evidenceLine(drop, shot)}.`,
      schema: analystResultSchema,
      routes,
      tier: "cheap",
    });
  } catch {
    return null;
  }
  const proposedRole = aiResult.rule?.role as CrewRoleId | undefined;
  if (!aiResult.rule || !proposedRole || !CREW_ROLE_IDS.includes(proposedRole)) return null;
  if ((await deps.activeLessonCount(proposedRole, channel)) >= MAX_ACTIVE_LESSONS_PER_ROLE) return null;
  return { role: proposedRole, channel, rule: aiResult.rule.rule, evidence: { videoId: video.id, at: drop.at, drop: drop.drop, shotId: shot?.shotId ?? null } };
}

/** Một video due: ghi lượt `crew_jobs(role="analyst")`, tìm điểm rơi, map về shot, và (nếu đủ bằng chứng) đề xuất quy tắc mới. */
async function analyzeVideo(channel: ChannelId, video: AnalystVideoRow, deps: AnalystDeps): Promise<void> {
  const ctx: CrewJobCtx = { videoId: video.id };
  const job = await deps.recorder.start("analyst", ctx);
  try {
    const curve = await deps.retentionCurve(channel, video.youtubeVideoId);
    if (!curve) {
      await job.skip("Thiếu quyền YouTube Analytics (needsReconnect) — bỏ qua, phân tích lại lượt sau.");
      return;
    }

    const drops = findDrops(curve, video.durationSec, DROPS_PER_VIDEO);
    const edlData = await deps.filmEditorEdl(video.id);
    const evidence = drops.map((drop) => ({ ...drop, shotId: edlData ? shotAt(edlData.edl, edlData.shots, drop.at)?.shotId ?? null : null }));

    const biggestDrop = drops[0];
    const lesson =
      biggestDrop && biggestDrop.drop >= SINGLE_VIDEO_DROP_EVIDENCE
        ? await proposeLesson({ channel, video, drop: biggestDrop, shot: edlData ? shotAt(edlData.edl, edlData.shots, biggestDrop.at) : null, deps })
        : null;
    if (lesson) await deps.insertLesson(lesson);

    await job.done({
      summary: lesson ? `${drops.length} điểm rơi — đề xuất quy tắc mới cho ${lesson.role}` : `${drops.length} điểm rơi, chưa đủ bằng chứng đề xuất quy tắc`,
      output: { drops: evidence },
    });
  } catch (e) {
    await job.fail(e);
  }
}

/** Video `video` tính là "video kế tiếp" của các quy tắc đang trial ra đời TRƯỚC nó, nếu quy tắc đó còn thiếu mẫu (`< n`) — gắn vào `trial_video_ids`. */
async function growTrialLessons(channel: ChannelId, video: AnalystVideoRow, n: number, deps: AnalystDeps): Promise<void> {
  const trials = await deps.trialLessons(channel);
  for (const lesson of trials) {
    if (lesson.trialVideoIds.length >= n) continue;
    if (lesson.createdAt >= video.publishAt) continue;
    if (lesson.trialVideoIds.includes(video.id)) continue;
    await deps.appendTrialVideo(lesson.id, video.id);
  }
}

type EvaluateTrialLessonInput = { lesson: CrewLesson; allVideos: AnalystVideoRow[]; n: number; now: Date; deps: AnalystDeps };

/** Đánh giá một quy tắc trial: so giữ chân 30s trung bình của `n` video TRƯỚC khi quy tắc ra đời với các video trial đã gán — chuyển `active`/`retired` nếu đã quyết được, giữ `trial` nếu chưa (hoặc chưa đọc được số liệu). */
async function evaluateTrialLesson(o: EvaluateTrialLessonInput): Promise<void> {
  const { lesson, allVideos, n, now, deps } = o;
  const channel = lesson.channel as ChannelId;
  const byId = new Map(allVideos.map((video) => [video.id, video]));
  const trialRows = lesson.trialVideoIds.map((id) => byId.get(id)).filter((row): row is AnalystVideoRow => row !== undefined);
  const baselineRows = allVideos.filter((video) => video.publishAt < lesson.createdAt).slice(-n);

  const after = await retention30sMetrics(channel, trialRows, deps);
  const before = await retention30sMetrics(channel, baselineRows, deps);
  if (before.length === 0 || after.length === 0) return; // chưa đọc được số liệu (thiếu quyền/report) — thử đánh giá lại lượt sau

  const evaluation = evaluateLesson({ before, after, startedAt: lesson.createdAt, now, n });
  if (evaluation.status === "trial") return;
  await deps.updateLessonStatus(lesson.id, {
    status: evaluation.status,
    reason: evaluation.reason,
    metricBefore: { avgRetention30s: average(before) },
    metricAfter: { avgRetention30s: average(after) },
  });
}

async function defaultChannelVideos(channel: ChannelId): Promise<AnalystVideoRow[]> {
  const rows = await db()
    .select({ id: videos.id, youtubeVideoId: videos.youtubeVideoId, durationSec: videos.durationSec, publishAt: videos.publishAt })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(eq(series.channel, channel));
  return rows
    .filter((row): row is { id: number; youtubeVideoId: string; durationSec: number; publishAt: Date } => row.youtubeVideoId != null && row.durationSec != null && row.publishAt != null)
    .sort((a, b) => a.publishAt.getTime() - b.publishAt.getTime());
}

async function defaultAnalyzedVideoIds(channel: ChannelId): Promise<Set<number>> {
  const rows = await db()
    .select({ videoId: crewJobs.videoId })
    .from(crewJobs)
    .innerJoin(videos, eq(videos.id, crewJobs.videoId))
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(and(eq(crewJobs.role, "analyst"), eq(series.channel, channel)));
  return new Set(rows.map((row) => row.videoId).filter((id): id is number => id != null));
}

async function defaultFilmEditorEdl(videoId: number): Promise<AnalystEdl | null> {
  const [row] = await db()
    .select({ output: crewJobs.output })
    .from(crewJobs)
    .where(and(eq(crewJobs.videoId, videoId), eq(crewJobs.role, "film-editor"), eq(crewJobs.status, "done")))
    .orderBy(desc(crewJobs.finishedAt))
    .limit(1);
  const parsed = edlSchema.safeParse(row?.output);
  // `shots` (giây bắt đầu/kết thúc của Director) không được lưu lại sau render — xem ghi chú phạm vi đầu file.
  return parsed.success ? { edl: parsed.data, shots: [] } : null;
}

async function defaultTrialLessons(channel: ChannelId): Promise<CrewLesson[]> {
  return db()
    .select()
    .from(crewLessons)
    .where(and(eq(crewLessons.channel, channel), eq(crewLessons.status, "trial")));
}

async function defaultActiveLessonCount(role: CrewRoleId, channel: ChannelId): Promise<number> {
  const rows = await db()
    .select({ id: crewLessons.id })
    .from(crewLessons)
    .where(and(eq(crewLessons.role, role), eq(crewLessons.channel, channel), eq(crewLessons.status, "active")));
  return rows.length;
}

async function defaultInsertLesson(lesson: NewLessonInput): Promise<void> {
  await db().insert(crewLessons).values(lesson);
}

async function defaultUpdateLessonStatus(id: number, patch: LessonStatusPatch): Promise<void> {
  await db().update(crewLessons).set(patch).where(eq(crewLessons.id, id));
}

async function defaultAppendTrialVideo(id: number, videoId: number): Promise<void> {
  await db()
    .update(crewLessons)
    .set({ trialVideoIds: sql`array_append(${crewLessons.trialVideoIds}, ${videoId})` })
    .where(eq(crewLessons.id, id));
}

/** Phụ thuộc thật mặc định — `runAnalyst` dùng khi chạy trong job daily; test truyền `overrides` để thay bản giả. */
function defaultAnalystDeps(): Omit<AnalystDeps, "provider" | "recorder"> {
  return {
    channelVideos: defaultChannelVideos,
    analyzedVideoIds: defaultAnalyzedVideoIds,
    filmEditorEdl: defaultFilmEditorEdl,
    retentionCurve: defaultRetentionCurve,
    trialLessons: defaultTrialLessons,
    activeLessonCount: defaultActiveLessonCount,
    insertLesson: defaultInsertLesson,
    updateLessonStatus: defaultUpdateLessonStatus,
    appendTrialVideo: defaultAppendTrialVideo,
  };
}

export type RunAnalystInput = { channel: ChannelId; provider: TextProvider; recorder?: CrewRecorder; deps?: Partial<Omit<AnalystDeps, "provider" | "recorder">> };

/**
 * Vòng cải tiến Analyst (spec §9): video kênh `channel` đăng ≥ 48h chưa phân tích → tìm điểm rơi giữ chân,
 * đề xuất quy tắc mới (`trial`) khi có bằng chứng, gắn video vào các quy tắc trial đang chờ mẫu, rồi đánh giá
 * các quy tắc trial đã đủ (hoặc quá 21 ngày) mẫu. Lỗi một video không chặn các video khác (đã ghi `crew_jobs`
 * qua `recorder`); lỗi đọc/ghi quy tắc trial chỉ bỏ qua quy tắc đó, không ném — vòng cải tiến không được làm hỏng job daily.
 */
export async function runAnalyst(o: RunAnalystInput): Promise<void> {
  const deps: AnalystDeps = { ...defaultAnalystDeps(), provider: o.provider, recorder: o.recorder ?? new CrewRecorder(), ...o.deps };
  const now = new Date();

  const allVideos = await deps.channelVideos(o.channel);
  const videosLast14Days = allVideos.filter((video) => now.getTime() - video.publishAt.getTime() <= DAYS_14_MS).length;
  const n = trialSize(videosLast14Days);

  const analyzedIds = await deps.analyzedVideoIds(o.channel);
  const due = allVideos.filter((video) => !analyzedIds.has(video.id) && now.getTime() - video.publishAt.getTime() >= ANALYSIS_DELAY_MS);

  for (const video of due) {
    await growTrialLessons(o.channel, video, n, deps).catch(() => {});
    await analyzeVideo(o.channel, video, deps);
  }

  const trials = await deps.trialLessons(o.channel);
  for (const lesson of trials) await evaluateTrialLesson({ lesson, allVideos, n, now, deps }).catch(() => {});
}
