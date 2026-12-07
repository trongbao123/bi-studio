// Đẩy mỗi video thành một job render.yml riêng (trần 355 phút/job) thay vì nhồi nhiều video vào một job daily.
// Khuôn theo `history-dispatch.ts`; không import `render.ts` (tránh vòng import) nên dựng tại chỗ nhận qua tham số.
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { videos } from "@/db/schema";
import { studioAiPaused } from "@/lib/ai/studio-pause";

/** Số job render.yml tối đa một lượt daily đẩy đi — mỗi job dựng 1 video, chừa phút Actions cho việc khác. */
export const MAX_RENDER_JOBS = 3;

/** Video đứng đầu hàng đợi (đã sắp thứ tự) được đẩy job riêng ở lượt này, tối đa `maxJobs`; phần còn lại giữ `queued` cho lượt sau. */
export function renderDispatchPlan(queue: readonly { id: number }[], maxJobs = MAX_RENDER_JOBS): number[] {
  return queue.slice(0, maxJobs).map((video) => video.id);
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
  if (paused) return false;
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

/** Giá trị cột `videos.meta` sau khi gộp thêm `patch` (nguyên tử trong SQL — không đọc rồi ghi đè, không mất trường của job khác). */
export function metaPatchSql(patch: Record<string, unknown>) {
  return sql`coalesce(${videos.meta}, '{}'::jsonb) || ${JSON.stringify(patch)}::jsonb`;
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
