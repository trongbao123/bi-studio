// Đẩy mỗi video thành một job render.yml riêng (trần 355 phút/job) thay vì nhồi nhiều video vào một job daily.
// Khuôn theo `history-dispatch.ts`; không import `render.ts` (tránh vòng import) nên dựng tại chỗ nhận qua tham số.
import { and, eq, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { metaPatchSql } from "./video-meta";
import { studioAiPaused } from "@/lib/ai/studio-pause";
import { HISTORY_GENRE } from "@/lib/story/history";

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

/** Input của `renderJobsToStart`. */
export type RenderJobsInput = { queue: readonly { id: number }[]; inFlight: number; maxJobs?: number };

/**
 * Video nào được bắt đầu ở lần gọi này: trần tính trên TỔNG job đang bay (không phải mỗi lần gọi — daily gọi
 * hàng đợi 3 lần/lượt). `maxJobs = 0` là rollback: không dispatch, mọi video trong hàng đợi dựng tại chỗ.
 */
export function renderJobsToStart({ queue, inFlight, maxJobs = MAX_RENDER_JOBS }: RenderJobsInput): number[] {
  if (maxJobs === 0) return queue.map((video) => video.id);
  return renderDispatchPlan(queue, Math.max(0, maxJobs - inFlight));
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

/** Video chưa được đẩy job riêng trong `RENDER_REDISPATCH_MINUTES` phút qua (quá hạn mà job không chạy thì tự đủ điều kiện đẩy lại). */
export function notDispatchedRecently(now: Date) {
  const cutoff = new Date(now.getTime() - RENDER_REDISPATCH_MINUTES * MS_PER_MINUTE).toISOString();
  return sql`coalesce((${videos.meta}->>'renderDispatchedAt')::timestamptz, 'epoch'::timestamptz) < ${cutoff}::timestamptz`;
}

/**
 * Số job render thường đang bay: video thường đang `rendering` + video `queued` vừa được đẩy job riêng chưa nhận
 * (cùng cửa sổ với `notDispatchedRecently`). Video lịch sử có job `historyauto` riêng nên không tính.
 */
export async function countRenderJobsInFlight(now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - RENDER_REDISPATCH_MINUTES * MS_PER_MINUTE).toISOString();
  const [row] = await db()
    .select({ count: sql<number>`count(*)::int` })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(and(
      sql`${series.genre} is distinct from ${HISTORY_GENRE}`,
      sql`${videos.meta}->'compilation' is null`,
      sql`${videos.meta}->'manualEditLease' is null`,
      or(
        eq(videos.status, "rendering"),
        and(eq(videos.status, "queued"), sql`(${videos.meta}->>'renderDispatchedAt')::timestamptz >= ${cutoff}::timestamptz`),
      ),
    ));
  return row?.count ?? 0;
}
