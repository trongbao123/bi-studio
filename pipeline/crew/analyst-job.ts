// Analyst (spec §9): video đăng ≥ 48h chưa phân tích → đọc đường giữ chân YouTube Analytics, tìm điểm rơi,
// ánh xạ về EDL đã dựng, xin AI viết nhận định + đề xuất ≤ 1 quy tắc có bằng chứng cho Sổ kinh nghiệm
// (`crew_lessons`, trạng thái `trial`), rồi đánh giá các quy tắc đang `trial` đã đủ (hoặc quá hạn) mẫu.
// File gọi I/O (DB, YouTube Analytics, AI) qua `deps` tiêm được — không phải policy/util thuần.
//
// Ghi chú phạm vi (review round 2): `DirectorShot[]` (giây bắt đầu/kết thúc) chỉ sống trong bộ nhớ lúc render.
// Round 1 từng gắn `directorShots` vào `crew_jobs.output` của lượt `film-editor` — SAI: video dài (lịch sử
// 1000+ shot) làm `output` vượt `capOutput` (200 KB), cắt mất LUÔN CẢ EDL (chưa nói tới shot). Nay tách sang
// lượt `director` riêng (vai mở từ Task 3), ghi dạng NÉN CỘT (`compactDirectorShots`, `./director-shots.ts`)
// nhỏ hơn hẳn mảng object cũ. Lượt `director` không có/không parse được (lượt cũ, lỗi…) → `defaultDirectorShots`
// trả `null`, `shotAt` không định vị được shot ("shot unknown"), Analyst tả điểm rơi bằng mốc giây — nhánh dự phòng.
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, chapters, crewJobs, crewLessons, series, videos, type CrewLesson, type CrewLessonMetric } from "@/db/schema";
import type { RoutedTextProvider } from "@/lib/ai/types";
import { evaluateLesson, findDrops, isAnalysisSettled, narrationAround, shotAt, SINGLE_VIDEO_DROP_EVIDENCE, trialSize, type NarrationExcerpt, type RetentionDrop } from "@/lib/crew/analyst";
import type { ChannelId } from "@/lib/crew/channel-style";
import { edlSchema, type Edl, type EdlShot } from "@/lib/crew/edl";
import { CREW_ROLE_IDS, type CrewRoleId } from "@/lib/crew/roster";
import { retentionCurve as defaultRetentionCurve, type RetentionPoint } from "@/lib/youtube-analytics";
import { CrewRecorder, type CrewJobCtx, type CrewJobHandle } from "../crew";
import { compactDirectorShotsSchema, expandDirectorShots, type ExpandedDirectorShots } from "./director-shots";
import { readHistoricalReach } from "@/lib/reach-history";
import { vnDay } from "../episode-plan";
import { z } from "zod";
import { CrewPromptKey } from "@/lib/prompts/enums/CrewPromptKey.enum";
import { promptText } from "@/lib/prompts/store";

/** Video đủ dữ liệu để Analyst đọc: đã có mã YouTube + thời lượng + mốc đăng. */
export type AnalystVideoRow = { id: number; youtubeVideoId: string; durationSec: number; publishAt: Date };

/** Shot đạo diễn + lời kể của video, giãn từ `crew_jobs.output` của lượt `director` gần nhất (`expandDirectorShots`). */
export type AnalystDirectorData = ExpandedDirectorShots;

/** Quy tắc mới đề xuất, chưa có id (DB tự sinh khi `insertLesson`). */
export type NewLessonInput = { role: CrewRoleId; channel: ChannelId; rule: string; evidence: unknown };
export type LessonStatusPatch = { status: "active" | "retired"; reason: string; metricBefore: CrewLessonMetric; metricAfter: CrewLessonMetric };

/** Phần phụ thuộc gọi I/O thật — tiêm được để test dùng bản giả, không chạm DB/AI thật. */
export type AnalystDeps = {
  /** Mọi video của kênh đã có mã YouTube + ngày đăng, theo thứ tự đăng tăng dần. */
  channelVideos: (channel: ChannelId) => Promise<AnalystVideoRow[]>;
  /** Id các video kênh đã có lượt `crew_jobs(role="analyst", status="done")` (phân tích THÀNH CÔNG — `skipped`/`failed` phải thử lại lượt sau, không tính đã xong). */
  analyzedVideoIds: (channel: ChannelId) => Promise<Set<number>>;
  /** EDL dựng video này, đọc từ `crew_jobs.output` của lượt `film-editor` đã `done` gần nhất; `null` = không có/không đọc được. */
  filmEditorEdl: (videoId: number) => Promise<Edl | null>;
  /** Shot đạo diễn + lời kể, đọc từ `crew_jobs.output` của lượt `director` đã `done` gần nhất; `null` = không có/không đọc được (xem ghi chú đầu file). */
  directorShots: (videoId: number) => Promise<AnalystDirectorData | null>;
  /** Nội dung chương gốc của video (`chapters.content`) — nguồn lời đọc ước lượng khi không có EDL/shot director; `""` = không có. */
  chapterContent: (videoId: number) => Promise<string>;
  /** Đường giữ chân video — xem `retentionCurve` (`src/lib/youtube-analytics.ts`); `null` = thiếu quyền (needsReconnect), mảng rỗng = báo cáo chưa sẵn. */
  thumbnailReach?: (channel: ChannelId, youtubeId: string) => Promise<ThumbnailReach | null>;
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
  /** Ngày VN (`vnDay`) lần cuối đã đánh giá quy tắc trial của kênh này — `null` = chưa từng. */
  lastEvaluatedDay: (channel: ChannelId) => Promise<string | null>;
  /** Ghi lại ngày VN vừa đánh giá quy tắc trial của kênh — giới hạn đánh giá tối đa 1 lần/ngày/kênh. */
  markEvaluatedDay: (channel: ChannelId, day: string) => Promise<void>;
  provider: RoutedTextProvider;
  recorder: CrewRecorder;
};

const HOURS_TO_MS = 3_600_000;
const HOURS_PER_DAY = 24;
const ANALYSIS_DELAY_HOURS = 48;
/** Video đăng ≥ 48h mới đủ dữ liệu giữ chân ổn định để phân tích (spec §9). */
const ANALYSIS_DELAY_MS = ANALYSIS_DELAY_HOURS * HOURS_TO_MS;
const TRIAL_SIZE_LOOKBACK_DAYS = 14;
const DAYS_14_MS = TRIAL_SIZE_LOOKBACK_DAYS * HOURS_PER_DAY * HOURS_TO_MS;
/** Tối đa 5 video/kênh/lượt daily — job daily chạy nhiều lần/ngày, dồn backlog thì xử lý dần, không gọi AI/Analytics dồn một lượt. */
const MAX_VIDEOS_PER_RUN = 5;
/** Số điểm rơi gửi AI đọc mỗi video — đủ để thấy mẫu, không làm prompt dài. */
const DROPS_PER_VIDEO = 3;
/** Tối đa M=5 quy tắc `active` mỗi vai (ràng buộc chung) — giữ prompt các vai gọn. */
const MAX_ACTIVE_LESSONS_PER_ROLE = 5;
const RETENTION_PERCENT_SCALE = 100;
const RETENTION_30S_MARK_SECONDS = 30;
/** Mốc 2 phút — ghi kèm giữ chân 30s vào `metricBefore`/`metricAfter` cho dễ đọc ở Studio; metric QUYẾT ĐỊNH active/retired vẫn là 30s (spec §9). */
const RETENTION_2MIN_MARK_SECONDS = 120;

const average = (values: number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;

/** Giữ chân tại giây `markSeconds` (điểm `ratio` gần `markSeconds/durationSec` nhất trên đường cong), theo %. */
function retentionAtMarkPercent(curve: RetentionPoint[], durationSec: number, markSeconds: number): number | null {
  if (durationSec <= 0 || curve.length === 0) return null;
  const targetRatio = Math.min(1, markSeconds / durationSec);
  const closest = curve.reduce((best, point) => (Math.abs(point.ratio - targetRatio) < Math.abs(best.ratio - targetRatio) ? point : best));
  return closest.watch * RETENTION_PERCENT_SCALE;
}

/** Giữ chân 30s + 2 phút của 1 video, đọc từ CÙNG một lần gọi `retentionCurve` (không gọi 2 lần cho 2 mốc). `null` = thiếu quyền/báo cáo chưa sẵn. */
type RetentionSample = { at30s: number; at2min: number };

async function retentionSampleFor(channel: ChannelId, video: AnalystVideoRow, deps: AnalystDeps): Promise<RetentionSample | null> {
  const curve = await deps.retentionCurve(channel, video.youtubeVideoId);
  if (!curve || curve.length === 0) return null;
  const at30s = retentionAtMarkPercent(curve, video.durationSec, RETENTION_30S_MARK_SECONDS);
  const at2min = retentionAtMarkPercent(curve, video.durationSec, RETENTION_2MIN_MARK_SECONDS);
  return at30s === null || at2min === null ? null : { at30s, at2min };
}

/** Mẫu giữ chân (30s + 2 phút) của các video trong `rows`, bỏ video không đọc được (thiếu quyền/chưa có report). */
async function retentionSamples(channel: ChannelId, rows: AnalystVideoRow[], deps: AnalystDeps): Promise<RetentionSample[]> {
  const values = await Promise.all(rows.map((row) => retentionSampleFor(channel, row, deps)));
  return values.filter((value): value is RetentionSample => value !== null);
}

const SUMMARY_NO_SOURCE_MATERIAL = "Không có nội dung gốc để phân tích (không EDL, không shot director, không nội dung chương — vd truyện làm ở DB cũ)";
const SUMMARY_BELOW_THRESHOLD = "dưới ngưỡng bằng chứng, không đề xuất quy tắc";
const SUMMARY_AI_DECLINED = "AI không đề xuất quy tắc mới";

/** Nguồn lời đọc ước lượng theo tỉ lệ (không phải lời kể chính xác của shot). */
const ESTIMATED_NARRATION_SOURCE: NarrationExcerpt["source"] = "estimated";

/** Nhãn lời kể mặc định khi lời đọc lấy chính xác từ shot. */
const DEFAULT_NARRATION_LABEL = "lời kể";

/** Hệ số đổi tỉ lệ CTR (0..1) sang phần trăm. */
const CTR_PERCENT_SCALE = 100;

/** Số đo CTR ảnh thu nhỏ của một video đã đăng. */
export type ThumbnailReach = {
  /** Số lượt hiển thị ảnh thu nhỏ. */
  impressions: number;
  /** Tỉ lệ nhấp (0..1). */
  ctrFraction: number;
  /** Ngày đầu của khoảng đo. */
  firstDay: string;
  /** Ngày cuối của khoảng đo. */
  lastDay: string;
};

/** Nhãn lời kể trong bằng chứng; lời đọc ước lượng mang nhãn riêng để AI biết đoạn có thể lệch ±1 đoạn. */
function narrationLabelOf(narration: NarrationExcerpt): string {
  if (narration.source === ESTIMATED_NARRATION_SOURCE) {
    return promptText(CrewPromptKey.AnalystEstimatedNarration);
  }

  return DEFAULT_NARRATION_LABEL;
}

/** Mô tả shot tại điểm rơi, hoặc ghi chú không định vị được shot. */
function shotEvidence(shot: EdlShot | null): string {
  if (!shot) {
    return promptText(CrewPromptKey.AnalystEvidenceNoShot);
  }

  const vars = { emotion: shot.emotion, pace: shot.pace, grade: shot.grade };

  return promptText(CrewPromptKey.AnalystEvidenceShot, vars);
}

/** Dòng bằng chứng điểm rơi: mốc giây + mức giảm, shot và lời kể (nếu có). */
function evidenceLine(drop: RetentionDrop, shot: EdlShot | null, narration: NarrationExcerpt | null): string {
  const baseVars = { at: String(Math.round(drop.at)), drop: (drop.drop * RETENTION_PERCENT_SCALE).toFixed(0) };
  const base = promptText(CrewPromptKey.AnalystEvidenceBase, baseVars);
  const shotPart = shotEvidence(shot);
  const narrationPart = narration ? ` — ${narrationLabelOf(narration)}: "${narration.text}"` : "";
  const line = `${base} — ${shotPart}${narrationPart}`;

  return line;
}

/** Số đo CTR ảnh thu nhỏ để đưa vào prompt; không có số đo thì rỗng. */
function reachContextOf(reach: ThumbnailReach | null | undefined): string {
  if (!reach) {
    return "";
  }

  const ctrPercent = (reach.ctrFraction * CTR_PERCENT_SCALE).toFixed(2);
  const vars = { first_day: reach.firstDay, last_day: reach.lastDay, ctr: ctrPercent, impressions: String(reach.impressions) };

  return promptText(CrewPromptKey.AnalystReach, vars);
}

const analystResultSchema = z.object({
  insight: z.string(),
  rule: z
    .object({ role: z.string(), rule: z.string() })
    .nullable()
    .optional()
    .default(null),
});

type ProposeLessonInput = { channel: ChannelId; video: AnalystVideoRow; drop: RetentionDrop; shot: EdlShot | null; narration: NarrationExcerpt | null; deps: AnalystDeps };

/**
 * Xin AI viết nhận định + đề xuất ≤ 1 quy tắc cho điểm rơi lớn nhất. Trả `null` khi AI không đề xuất (hoặc vai
 * không hợp lệ, hoặc vai đó đã đạt M=5 active) — đây là kết quả HỢP LỆ, không phải lỗi. Lỗi gọi AI (hết quota,
 * mạng…) được NÉM ra cho `analyzeVideo` tự quyết `job.skip` (thử lại lượt sau) — không nuốt lỗi ở đây.
 */
async function proposeLesson(o: ProposeLessonInput): Promise<{ insight: string; lesson: NewLessonInput | null }> {
  const { channel, video, drop, shot, narration, deps } = o;
  const reach = await deps.thumbnailReach?.(channel, video.youtubeVideoId);
  const promptVars = {
    channel,
    video_id: String(video.id),
    youtube_id: video.youtubeVideoId,
    evidence: evidenceLine(drop, shot, narration),
    reach: reachContextOf(reach),
  };
  const aiResult = await deps.provider.generateJson({
    system: promptText(CrewPromptKey.AnalystSystem),
    prompt: promptText(CrewPromptKey.AnalystPrompt, promptVars),
    schema: analystResultSchema,
    job: "analyst",
    tier: "cheap",
  });
  const proposedRole = aiResult.rule?.role as CrewRoleId | undefined;
  if (!aiResult.rule || !proposedRole || !CREW_ROLE_IDS.includes(proposedRole)) return { insight: aiResult.insight, lesson: null };
  if ((await deps.activeLessonCount(proposedRole, channel)) >= MAX_ACTIVE_LESSONS_PER_ROLE) return { insight: aiResult.insight, lesson: null };
  return { insight: aiResult.insight, lesson: { role: proposedRole, channel, rule: aiResult.rule.rule, evidence: { videoId: video.id, reach, at: drop.at, drop: drop.drop, shotId: shot?.shotId ?? null, narrationSource: narration?.source ?? null } } };
}

/** Kết quả phân tích 1 video — `"no-access"` báo cho `runAnalyst` biết kênh mất quyền Analytics, dừng cả lượt (không lặp mỗi video). */
type AnalyzeVideoOutcome = "ok" | "no-access";

type StrongDropInput = {
  channel: ChannelId;
  video: AnalystVideoRow;
  strongest: { drop: RetentionDrop; shot: EdlShot | null; narration: NarrationExcerpt | null };
  outputDrops: unknown[];
  job: CrewJobHandle;
  deps: AnalystDeps;
};

/** Điểm rơi lớn nhất đủ ngưỡng và có bằng chứng: xin AI đề xuất quy tắc, lưu nếu có, ghi lượt `done` kèm nguồn lời đọc. AI lỗi → `skip` để lượt sau thử lại (không `done`, nếu không video bị coi là đã xong). */
async function recordStrongDrop(o: StrongDropInput): Promise<void> {
  const { channel, video, strongest, outputDrops, job, deps } = o;
  try {
    const { insight, lesson } = await proposeLesson({ channel, video, ...strongest, deps });
    if (lesson) await deps.insertLesson(lesson);
    await job.done({
      summary: lesson ? `${outputDrops.length} điểm rơi — đề xuất quy tắc mới cho ${lesson.role}` : `${outputDrops.length} điểm rơi, ${SUMMARY_AI_DECLINED}`,
      output: { youtubeId: video.youtubeVideoId, channel, insight, recommendation: lesson?.rule, narrationSource: strongest.narration?.source ?? null, drops: outputDrops },
    });
  } catch (e) {
    await job.skip(`AI đề xuất quy tắc lỗi, thử lại lượt sau: ${e instanceof Error ? e.message : e}`);
  }
}

/** Một video due: ghi lượt `crew_jobs(role="analyst")`, tìm điểm rơi, map về shot (gọi `shotAt` đúng 1 lần/điểm rơi), và (nếu đủ bằng chứng) đề xuất quy tắc mới. */
async function analyzeVideo(channel: ChannelId, video: AnalystVideoRow, deps: AnalystDeps): Promise<AnalyzeVideoOutcome> {
  const ctx: CrewJobCtx = { videoId: video.id };
  const job = await deps.recorder.start("analyst", ctx);
  try {
    const curve = await deps.retentionCurve(channel, video.youtubeVideoId);
    if (curve === null) {
      await job.skip(`Thiếu quyền YouTube Analytics (needsReconnect) cho kênh ${channel} — dừng cả lượt này, thử lại lượt sau.`);
      return "no-access";
    }
    if (curve.length === 0) {
      await job.skip("Báo cáo giữ chân chưa sẵn (0 dòng) cho video này — thử lại lượt sau.");
      return "ok";
    }

    const drops = findDrops(curve, video.durationSec, DROPS_PER_VIDEO);
    const edl = await deps.filmEditorEdl(video.id);
    const directorData = await deps.directorShots(video.id);
    const dropShotPairs = drops.map((drop) => ({ drop, shot: edl ? shotAt(edl, directorData?.shots ?? [], drop.at) : null }));
    const outputDrops = dropShotPairs.map(({ drop, shot }) => ({ ...drop, shotId: shot?.shotId ?? null }));
    const biggest = dropShotPairs[0];

    if (biggest && biggest.drop.drop >= SINGLE_VIDEO_DROP_EVIDENCE) {
      const narrationInput = { at: biggest.drop.at, durationSec: video.durationSec, edlShot: biggest.shot, director: directorData };
      const recordedNarration = narrationAround({ ...narrationInput, chapterContent: "" });
      const narration = recordedNarration ?? narrationAround({ ...narrationInput, chapterContent: await deps.chapterContent(video.id) });
      if (!biggest.shot && !narration) {
        // Video đã đăng không bao giờ có thêm EDL/director/nội dung → trạng thái vĩnh viễn: `done` một lần, `narrationSource: null` để `isAnalysisSettled` coi là xong.
        await job.done({ summary: `${drops.length} điểm rơi — ${SUMMARY_NO_SOURCE_MATERIAL}`, output: { youtubeId: video.youtubeVideoId, channel, narrationSource: null, drops: outputDrops } });
        return "ok";
      }
      await recordStrongDrop({ channel, video, strongest: { drop: biggest.drop, shot: biggest.shot, narration }, outputDrops, job, deps });
      return "ok";
    }

    await job.done({ summary: `${drops.length} điểm rơi, ${SUMMARY_BELOW_THRESHOLD}`, output: { channel, youtubeId: video.youtubeVideoId, belowThreshold: true, drops: outputDrops } });
    return "ok";
  } catch (e) {
    await job.fail(e);
    return "ok";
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

/** Đánh giá một quy tắc trial: so giữ chân 30s trung bình của `n` video TRƯỚC khi quy tắc ra đời với các video trial đã gán — chuyển `active`/`retired` nếu đã quyết được, giữ `trial` nếu chưa (hoặc chưa đọc được số liệu). Ghi kèm giữ chân 2 phút vào số đo (tham khảo, không quyết định trạng thái). */
async function evaluateTrialLesson(o: EvaluateTrialLessonInput): Promise<void> {
  const { lesson, allVideos, n, now, deps } = o;
  const channel = lesson.channel as ChannelId;
  const byId = new Map(allVideos.map((video) => [video.id, video]));
  const trialRows = lesson.trialVideoIds.map((id) => byId.get(id)).filter((row): row is AnalystVideoRow => row !== undefined);
  const baselineRows = allVideos.filter((video) => video.publishAt < lesson.createdAt).sort((a,b) => a.publishAt.getTime() - b.publishAt.getTime()).slice(-n);

  const afterSamples = await retentionSamples(channel, trialRows, deps);
  const beforeSamples = await retentionSamples(channel, baselineRows, deps);
  if (beforeSamples.length === 0 || afterSamples.length === 0) return; // chưa đọc được số liệu (thiếu quyền/report) — thử đánh giá lại lượt sau

  const before = beforeSamples.map((sample) => sample.at30s);
  const after = afterSamples.map((sample) => sample.at30s);
  const evaluation = evaluateLesson({ before, after, startedAt: lesson.createdAt, now, n });
  if (evaluation.status === "trial") return;
  await deps.updateLessonStatus(lesson.id, {
    status: evaluation.status,
    reason: evaluation.reason,
    metricBefore: { avgRetention30s: average(before), avgRetention2min: average(beforeSamples.map((sample) => sample.at2min)) },
    metricAfter: { avgRetention30s: average(after), avgRetention2min: average(afterSamples.map((sample) => sample.at2min)) },
  });
}

async function defaultChannelVideos(channel: ChannelId): Promise<AnalystVideoRow[]> {
  const rows = await db()
    .select({ id: videos.id, youtubeVideoId: videos.youtubeVideoId, durationSec: videos.durationSec, publishAt: videos.publishAt })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(eq(series.channel, channel))
    .orderBy(sql`(select max(${crewJobs.id}) from ${crewJobs} where ${crewJobs.videoId} = ${videos.id} and ${crewJobs.role} = 'analyst') asc nulls first`, videos.publishAt);
  return rows
    .filter((row): row is { id: number; youtubeVideoId: string; durationSec: number; publishAt: Date } => row.youtubeVideoId != null && row.durationSec != null && row.publishAt != null)
    ;
}

/** Chỉ đếm lượt `done` đã chốt (`isAnalysisSettled`: lượt cũ thiếu nguồn lời đọc mà có điểm rơi ≥ ngưỡng được xét lại một lần) — `skipped`/`failed` phải thử lại lượt sau (xem `analyzeVideo`: AI lỗi/hết quota/thiếu quyền ghi `skip`, không `done`). */
async function defaultAnalyzedVideoIds(channel: ChannelId): Promise<Set<number>> {
  const rows = await db()
    .select({ videoId: crewJobs.videoId, output: crewJobs.output })
    .from(crewJobs)
    .innerJoin(videos, eq(videos.id, crewJobs.videoId))
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(and(eq(crewJobs.role, "analyst"), eq(crewJobs.status, "done"), eq(series.channel, channel),
      sql`${crewJobs.output}->>'youtubeId' = ${videos.youtubeVideoId}`, sql`${crewJobs.output}->>'channel' = ${channel}`));
  return new Set(rows.filter((row) => isAnalysisSettled(row.output)).map((row) => row.videoId).filter((id): id is number => id != null));
}

async function defaultChapterContent(videoId: number): Promise<string> {
  const [row] = await db()
    .select({ content: chapters.content })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .where(eq(videos.id, videoId))
    .limit(1);
  return row?.content ?? "";
}

async function defaultFilmEditorEdl(videoId: number): Promise<Edl | null> {
  const [row] = await db()
    .select({ output: crewJobs.output })
    .from(crewJobs)
    .where(and(eq(crewJobs.videoId, videoId), eq(crewJobs.role, "film-editor"), eq(crewJobs.status, "done")))
    .orderBy(desc(crewJobs.finishedAt))
    .limit(1);
  const parsed = edlSchema.safeParse(row?.output);
  // Thất bại khi: không có lượt film-editor nào, HOẶC `output` bị `capOutput` cắt (EDL quá lớn) — "shot unknown".
  return parsed.success ? parsed.data : null;
}

async function defaultDirectorShots(videoId: number): Promise<AnalystDirectorData | null> {
  const [row] = await db()
    .select({ output: crewJobs.output })
    .from(crewJobs)
    .where(and(eq(crewJobs.videoId, videoId), eq(crewJobs.role, "director"), eq(crewJobs.status, "done")))
    .orderBy(desc(crewJobs.finishedAt))
    .limit(1);
  const parsed = compactDirectorShotsSchema.safeParse(row?.output);
  // Thất bại khi: không có lượt director nào, HOẶC lượt cũ ghi trước khi `compactDirectorShots` tồn tại,
  // HOẶC `output` không đúng hình dạng — mọi trường hợp đều hợp lệ ("shot unknown", `shotAt` nhận `shots: []`).
  return parsed.success ? expandDirectorShots(parsed.data) : null;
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

/** Khoá `app_settings` giữ ngày VN lần cuối đã đánh giá quy tắc trial của kênh — 1 khoá/kênh, không đụng các khoá `app_settings` khác. */
const analystEvalKey = (channel: ChannelId): string => `analyst_eval:${channel}`;
type AnalystEvalMark = { day: string };

async function defaultLastEvaluatedDay(channel: ChannelId): Promise<string | null> {
  const [row] = await db()
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, analystEvalKey(channel)))
    .catch(() => []);
  const mark = row?.value as AnalystEvalMark | undefined;
  return typeof mark?.day === "string" ? mark.day : null;
}

async function defaultMarkEvaluatedDay(channel: ChannelId, day: string): Promise<void> {
  const value: AnalystEvalMark = { day };
  await db()
    .insert(appSettings)
    .values({ key: analystEvalKey(channel), value })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
}

/** Phụ thuộc thật mặc định — `runAnalyst` dùng khi chạy trong job daily; test truyền `overrides` để thay bản giả. */
function defaultAnalystDeps(): Omit<AnalystDeps, "provider" | "recorder"> {
  return {
    channelVideos: defaultChannelVideos,
    analyzedVideoIds: defaultAnalyzedVideoIds,
    filmEditorEdl: defaultFilmEditorEdl,
    directorShots: defaultDirectorShots,
    chapterContent: defaultChapterContent,
    thumbnailReach: readHistoricalReach,
    retentionCurve: defaultRetentionCurve,
    trialLessons: defaultTrialLessons,
    activeLessonCount: defaultActiveLessonCount,
    insertLesson: defaultInsertLesson,
    updateLessonStatus: defaultUpdateLessonStatus,
    appendTrialVideo: defaultAppendTrialVideo,
    lastEvaluatedDay: defaultLastEvaluatedDay,
    markEvaluatedDay: defaultMarkEvaluatedDay,
  };
}

export type RunAnalystInput = { channel: ChannelId; provider: RoutedTextProvider; recorder?: CrewRecorder; deps?: Partial<Omit<AnalystDeps, "provider" | "recorder">> };

/** Video due để phân tích: chưa phân tích xong, đăng ≥ 48h, tối đa `MAX_VIDEOS_PER_RUN` video/lượt (video cũ nhất trước, `allVideos` đã sắp theo `publishAt` tăng dần). */
function dueVideos(allVideos: AnalystVideoRow[], analyzedIds: Set<number>, now: Date): AnalystVideoRow[] {
  return allVideos
    .filter((video) => {
      if (analyzedIds.has(video.id)) return false;
      const age = now.getTime() - video.publishAt.getTime();
      return age >= ANALYSIS_DELAY_MS;
    })
    .slice(0, MAX_VIDEOS_PER_RUN);
}

/**
 * Vòng cải tiến Analyst (spec §9): video kênh `channel` đăng ≥ 48h (tối đa 5 video/lượt)
 * chưa phân tích → tìm điểm rơi giữ chân, đề xuất quy tắc mới (`trial`) khi có bằng chứng, gắn video vào các
 * quy tắc trial đang chờ mẫu, rồi đánh giá quy tắc trial (tối đa 1 lần/ngày VN/kênh — `lastEvaluatedDay`).
 * Mất quyền YouTube Analytics (`needsReconnect`) → dừng cả lượt phân tích video ngay sau video đầu phát hiện
 * (1 lượt `crew_jobs` skip, không lặp mỗi video). Lỗi một video khác (AI lỗi/hết quota) chỉ `skip` (thử lại
 * lượt sau); lỗi đọc/ghi quy tắc trial chỉ bỏ qua quy tắc đó — vòng cải tiến không được làm hỏng job daily.
 */
export async function runAnalyst(o: RunAnalystInput): Promise<void> {
  const deps: AnalystDeps = { ...defaultAnalystDeps(), provider: o.provider, recorder: o.recorder ?? new CrewRecorder(), ...o.deps };
  const now = new Date();

  const allVideos = await deps.channelVideos(o.channel);
  const videosLast14Days = allVideos.filter((video) => now.getTime() - video.publishAt.getTime() <= DAYS_14_MS).length;
  const n = trialSize(videosLast14Days);

  const analyzedIds = await deps.analyzedVideoIds(o.channel);
  const due = dueVideos(allVideos, analyzedIds, now);

  for (const video of due) {
    await growTrialLessons(o.channel, video, n, deps).catch(() => {});
    const outcome = await analyzeVideo(o.channel, video, deps);
    if (outcome === "no-access") break; // kênh mất quyền Analytics — các video còn lại trong `due` chắc cũng vậy.
  }

  const today = vnDay(now);
  if ((await deps.lastEvaluatedDay(o.channel).catch(() => null)) === today) return; // đã đánh giá hôm nay rồi.
  const trials = await deps.trialLessons(o.channel);
  for (const lesson of trials) await evaluateTrialLesson({ lesson, allVideos, n, now, deps }).catch(() => {});
  await deps.markEvaluatedDay(o.channel, today).catch(() => {});
}
