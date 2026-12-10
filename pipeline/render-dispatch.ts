// Đẩy mỗi video thành một job render.yml riêng (trần 355 phút/job) thay vì nhồi nhiều video vào một job daily.
// Khuôn theo `history-dispatch.ts`; không import `render.ts` (tránh vòng import) nên dựng tại chỗ nhận qua tham số.
import { and, eq, gt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { metaPatchSql } from "./video-meta";
import { studioAiPaused } from "@/lib/ai/studio-pause";
import { HISTORY_GENRE, isHistoryStory } from "@/lib/story/history";

const DEFAULT_MAX_RENDER_JOBS = 3;
/** Quá ngần này mili giây GitHub chưa trả lời thì bỏ dispatch (rơi về dựng tại chỗ) thay vì treo daily. */
const DISPATCH_TIMEOUT_MS = 15_000;

/** Số job từ biến môi trường: số nguyên ≥ 0 (0 = tắt dispatch); trống/rác/âm/lẻ → mặc định. */
function configuredMaxJobs(raw: string | undefined): number {
  const jobs = Number(raw);
  if (!raw?.trim() || !Number.isInteger(jobs) || jobs < 0) return DEFAULT_MAX_RENDER_JOBS;
  return jobs;
}

/**
 * Trần số job render.yml (video thường) chạy cùng lúc — mỗi job dựng 1 video, chừa phút Actions cho việc khác.
 * Đổi bằng biến `RENDER_MAX_JOBS`; `0` = rollback về dựng tất cả trong job daily.
 */
export const MAX_RENDER_JOBS = configuredMaxJobs(process.env.RENDER_MAX_JOBS);

/** Video đứng đầu hàng đợi (đã sắp thứ tự) được đẩy job riêng ở lượt này, tối đa `maxJobs`; phần còn lại giữ `queued` cho lượt sau. */
export function renderDispatchPlan(queue: readonly { id: number }[], maxJobs = MAX_RENDER_JOBS): number[] {
  return queue.slice(0, maxJobs).map((video) => video.id);
}

/** Input của `renderJobsToStart`. `busyChannels`: kênh đang có video dựng/đã đẩy job — không đẩy thêm video của kênh đó. */
export type RenderJobsInput = { queue: readonly { id: number; channel?: string }[]; inFlight: number; maxJobs?: number; busyChannels?: ReadonlySet<string> };

/**
 * Video nào được bắt đầu ở lần gọi này: mỗi kênh tối đa 1 video (dựng tuần tự — nhiều job cùng vẽ một acc Codex
 * làm lượt vẽ chập chờn), trần tính trên TỔNG job đang bay (daily gọi hàng đợi 3 lần/lượt).
 * `maxJobs = 0` là rollback: không dispatch, mọi video dựng tại chỗ lần lượt trong job daily.
 */
export function renderJobsToStart({ queue, inFlight, maxJobs = MAX_RENDER_JOBS, busyChannels = new Set() }: RenderJobsInput): number[] {
  if (maxJobs === 0) return queue.map((video) => video.id);
  const taken = new Set(busyChannels);
  const oneEach = queue.filter((video) => {
    if (!video.channel) return true;
    if (taken.has(video.channel)) return false;
    taken.add(video.channel);
    return true;
  });
  return renderDispatchPlan(oneEach, Math.max(0, maxJobs - inFlight));
}

/** Một video chờ render trong hàng đợi chung (không gồm lịch sử — `historyauto` lo trọn vòng riêng). */
export type RenderQueueRow = {
  id: number; channel: string; genre: string; rank?: number | null;
  /** Số bước tiến độ đã `done` của lượt dựng trước — video dở nhiều nhất dựng tiếp trước video mới. */
  doneSteps?: number | null;
};

/** `meta.renderRank` (chủ kênh/AI xếp theo số liệu view): nhỏ dựng trước, video không có hạng đứng sau mọi video có hạng. */
function byRank(a: RenderQueueRow, b: RenderQueueRow) {
  return (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER);
}

/** Video đã làm dở nhiều bước hơn thì đứng trước (hoàn thành cái đang dở trước khi bốc cái mới); không có số = chưa làm bước nào. */
function byDoneSteps(a: RenderQueueRow, b: RenderQueueRow) {
  return (b.doneSteps ?? 0) - (a.doneSteps ?? 0);
}

/**
 * Thứ tự hàng đợi render: kênh phụ (đang ưu tiên) trước kênh gốc, cùng kênh theo hạng → video dở nhiều bước → id.
 * Video lịch sử không vào đây (dựng bằng `renderVideo` chung là sai pipeline).
 */
export function sortRenderQueue(rows: RenderQueueRow[]): RenderQueueRow[] {
  return rows
    .filter((v) => !isHistoryStory(v))
    .sort((a, b) => Number(a.channel === "main") - Number(b.channel === "main") || byRank(a, b) || byDoneSteps(a, b) || a.id - b.id);
}

/**
 * Đẩy job render.yml dựng riêng video `videoId`. Trả `true` khi GitHub nhận lệnh; tạm ngưng AI, thiếu token/repo,
 * 403 (token thiếu `actions: write`) hay lỗi mạng đều trả `false` và chỉ log — bên gọi tự dựng tại chỗ.
 */
export async function dispatchRenderJob(videoId: number): Promise<boolean> {
  const paused = await studioAiPaused().catch((error) => {
    console.warn("⚠ Không đọc được trạng thái tạm ngưng AI:", error instanceof Error ? error.message : error);
    return true;
  });
  if (paused || MAX_RENDER_JOBS === 0) return false;
  const token = process.env.GH_TOKEN;
  const repo = process.env.GITHUB_REPOSITORY ?? process.env.GH_REPO;
  if (!token || !repo) {
    console.log(`  Video #${videoId}: thiếu quyền actions:write — không đẩy được job riêng, dựng tại chỗ`);
    return false;
  }
  const res = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/render.yml/dispatches`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
    body: JSON.stringify({ ref: "main", inputs: { video_id: String(videoId) } }),
    signal: AbortSignal.timeout(DISPATCH_TIMEOUT_MS),
  }).catch((error) => ({ ok: false, status: String(error) }) as const);
  if (!res.ok) {
    console.log(`  Video #${videoId}: dispatch lỗi ${res.status} — dựng tại chỗ`);
    return false;
  }
  return true;
}

/** Đẩy job riêng cho video; không đẩy được thì dựng ngay tại chỗ bằng `renderLocally` (lỗi của nó ném nguyên vẹn lên bên gọi). */
export async function renderOrDispatch(videoId: number, renderLocally: (videoId: number) => Promise<unknown>): Promise<"dispatched" | "rendered"> {
  if (await dispatchRenderJob(videoId)) return "dispatched";
  await renderLocally(videoId);
  return "rendered";
}

/** Video vừa được đẩy job riêng chưa tới ngần này phút thì chưa đẩy lại — job cần thời gian chạy lên và nhận video. */
const RENDER_REDISPATCH_MINUTES = 30;
const MS_PER_MINUTE = 60_000;

/** Số bước tiến độ đã `done` của video (SQL) — video dở nhiều bước được dựng tiếp trước video mới. */
export const renderDoneStepsSql = sql<number>`(select count(*)::int from jsonb_each(coalesce(${videos.progress}->'steps', '{}'::jsonb)) as step(key, value) where step.value->>'state' = 'done')`;

/**
 * Ghi dấu "đã đẩy job riêng lúc này" vào `meta.renderDispatchedAt`. Video vẫn `queued` tới khi job nhận nó
 * (`renderVideo` đổi sang `rendering`), nên không có dấu này lượt daily kế sẽ đẩy trùng.
 */
export async function markRenderDispatched(videoId: number): Promise<void> {
  await db().update(videos).set({ meta: metaPatchSql({ renderDispatchedAt: new Date().toISOString() }) }).where(eq(videos.id, videoId));
}

/**
 * Video không đang được viết lại truyện (`meta.slimRewriting`, xem life-rewrite.ts). `renderVideo` hoãn nhận video đó, nên nếu nó
 * đứng đầu hàng thì chiếm "1 video/kênh" mỗi lượt mà không dựng được gì, chặn cả hàng phía sau — loại khỏi hàng đợi ngay từ đầu.
 */
export const notSlimRewriting = () => sql`${videos.meta}->>'slimRewriting' is distinct from 'true'`;

/** Video chưa được đẩy job riêng trong `RENDER_REDISPATCH_MINUTES` phút qua (quá hạn mà job không chạy thì tự đủ điều kiện đẩy lại). */
export function notDispatchedRecently(now: Date) {
  const cutoff = new Date(now.getTime() - RENDER_REDISPATCH_MINUTES * MS_PER_MINUTE).toISOString();
  return sql`coalesce((${videos.meta}->>'renderDispatchedAt')::timestamptz, 'epoch'::timestamptz) < ${cutoff}::timestamptz`;
}

/** Video thường (không lịch sử, không tập hợp, không đang sửa tay) — điều kiện chung của hàng đợi render job riêng. */
const regularVideo = () => and(
  sql`${series.genre} is distinct from ${HISTORY_GENRE}`,
  sql`${videos.meta}->'compilation' is null`,
  sql`${videos.meta}->'manualEditLease' is null`,
);

/**
 * Job render thường đang bay: video `rendering` + video `queued` vừa được đẩy job riêng chưa nhận (cùng cửa sổ với
 * `notDispatchedRecently`). Trả số job và các kênh đang bận. Video lịch sử có job `historyauto` riêng nên không tính.
 */
export async function renderJobsInFlight(now: Date): Promise<{ count: number; channels: Set<string> }> {
  const cutoff = new Date(now.getTime() - RENDER_REDISPATCH_MINUTES * MS_PER_MINUTE).toISOString();
  const rows = await db()
    .select({ channel: series.channel })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(and(
      regularVideo(),
      or(
        eq(videos.status, "rendering"),
        and(eq(videos.status, "queued"), sql`(${videos.meta}->>'renderDispatchedAt')::timestamptz >= ${cutoff}::timestamptz`),
      ),
    ));
  return { count: rows.length, channels: new Set(rows.map((row) => row.channel)) };
}

/** Video "rendering" có nhịp tim (Tracker cập nhật mỗi phút) trong ngần này thì coi là đang dựng thật. */
const RENDER_ALIVE_MS = 30 * MS_PER_MINUTE;

/** Video khác của cùng kênh đang dựng thật (không tính video kẹt quá `RENDER_ALIVE_MS`) — có thì trả id, không thì null. */
export async function otherRenderInChannel(channel: string, videoId: number, now = new Date()): Promise<number | null> {
  const [row] = await db()
    .select({ id: videos.id })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(and(regularVideo(), eq(series.channel, channel), eq(videos.status, "rendering"), sql`${videos.id} <> ${videoId}`, gt(videos.updatedAt, new Date(now.getTime() - RENDER_ALIVE_MS))))
    .limit(1);
  return row?.id ?? null;
}

/**
 * Dựng xong (hoặc dừng) một video: đẩy ngay job cho video kế của cùng kênh thay vì chờ lượt daily (3 tiếng).
 * Kênh vẫn bận (vd video vừa rồi đã tự đẩy lượt kế của chính nó) thì thôi.
 */
export async function dispatchNextInChannel(channel: string): Promise<number | null> {
  const now = new Date();
  if ((await renderJobsInFlight(now)).channels.has(channel)) return null;
  const rows = await db()
    .select({ id: videos.id, channel: series.channel, genre: series.genre, rank: sql<number | null>`(${videos.meta}->>'renderRank')::int`, doneSteps: renderDoneStepsSql })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(and(regularVideo(), eq(series.channel, channel), eq(series.autopilot, true), eq(videos.status, "queued"), notSlimRewriting(), notDispatchedRecently(now)));
  const next = sortRenderQueue(rows)[0];
  if (!next || !(await dispatchRenderJob(next.id))) return null;
  await markRenderDispatched(next.id);
  return next.id;
}
