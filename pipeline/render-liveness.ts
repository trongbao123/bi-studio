// Nhận diện video "đang render" đã chết (job bị huỷ/hết giờ) và trả về hàng đợi. Tách khỏi `daily.ts` (đã vượt 400 dòng).
import { and, eq, lte, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { confirmedTerminalManualRun, withoutRunningLegacyEdit } from "@/lib/crew/manual-edit-lease";
import { isFootballStory } from "@/lib/football/football-story";
import { isHistoryStory } from "@/lib/story/history";

const MINUTES_PER_HOUR = 60;
const MS_PER_MINUTE = 60_000;
/** Video kẹt "đang render" im lặng quá ngần này phút coi là chắc chắn kẹt (job bị huỷ/hết giờ giữa chừng). */
const STUCK_MINUTES = 30;
/** Video lịch sử dựng tới 4,5 giờ máy — ngưỡng kẹt phải dài hơn hẳn, không thì video đang dựng dở bị requeue giữa chừng. */
const HISTORY_STUCK_HOURS = 7;
const HISTORY_STUCK_MINUTES = HISTORY_STUCK_HOURS * MINUTES_PER_HOUR;

/** Video "đang render" im lặng quá ngưỡng (thường/lịch sử) thì coi là kẹt, cần xếp lại hàng đợi. */
export function isRenderStuck(history: boolean, updatedAt: Date, now = new Date()): boolean {
  const minutes = (now.getTime() - updatedAt.getTime()) / MS_PER_MINUTE;
  return minutes >= (history ? HISTORY_STUCK_MINUTES : STUCK_MINUTES);
}

/** Một video đang "rendering" cần xét còn sống không: nhịp tim gần nhất + run GitHub đã kết thúc chưa. */
export type RenderLiveness = { history: boolean; updatedAt: Date; now: Date; runTerminated: boolean };

/**
 * Video đang "rendering" đã chết chưa. Run GitHub chứa nó đã kết thúc (hết giờ/bị huỷ) thì chết ngay — không cần chờ
 * ngưỡng im lặng, vì worker đã không còn để gửi nhịp tim; không biết trạng thái run (máy nhà, tra lỗi) thì giữ ngưỡng
 * `isRenderStuck`.
 */
export function isRenderDead({ history, updatedAt, now, runTerminated }: RenderLiveness): boolean {
  if (runTerminated) return true;
  return isRenderStuck(history, updatedAt, now);
}

/**
 * Run GitHub của video đã kết thúc chưa. Tra qua `confirmedTerminalManualRun` (đã chặn run_url của repo lạ, không
 * gửi token đi nơi khác); mọi lỗi/thiếu thông tin đều trả `false` để rơi về ngưỡng im lặng, không requeue bừa.
 */
export async function renderRunTerminated(runUrl: string | null | undefined): Promise<boolean> {
  return (await confirmedTerminalManualRun(runUrl)) !== null;
}

/** Video "rendering" đã bị xét chết: dữ liệu cần để dựng điều kiện ghi lại. */
export type DeadCandidate = { id: number; history: boolean; runUrl: string | null; runTerminated: boolean; updatedAt: Date };

/** Run cũ đã kết thúc mà nhịp tim mới hơn ngần này phút thì video có thể vừa được nhận lại, chưa kịp ghi run_url mới. */
const RUN_END_GRACE_MINUTES = 5;

/** Input của `runEndCountsAsDead`. */
export type RunEndEvidence = { runTerminated: boolean; updatedAt: Date; now: Date };

/**
 * Run đã kết thúc có đủ làm bằng chứng video chết không: video lịch sử vừa claim giữ run_url cũ (đã completed) tới
 * khi `history-render` ghi run_url mới, nên chỉ tin khi nhịp tim đã im quá thời gian ân hạn.
 */
export function runEndCountsAsDead({ runTerminated, updatedAt, now }: RunEndEvidence): boolean {
  if (!runTerminated) return false;
  return (now.getTime() - updatedAt.getTime()) / MS_PER_MINUTE >= RUN_END_GRACE_MINUTES;
}

/**
 * Điều kiện ghi lại lúc requeue: video chết vì run kết thúc thì phải còn đúng run đó VÀ chưa có nhịp tim mới hơn mốc
 * lúc quét (video lịch sử vừa được claim giữ run_url cũ; so ở độ chính xác mili giây vì `Date` JS không giữ micro giây của cột); chết vì im lặng thì nhịp tim vẫn cũ.
 */
export function stillDeadAtWrite(video: DeadCandidate, now: Date) {
  // Worker mới nhận video ghi run_url khác và đổi updatedAt → bản ghi đã được nhận lại thì không bị requeue nhầm.
  if (video.runTerminated && video.runUrl) return and(eq(videos.id, video.id), eq(videos.runUrl, video.runUrl), sql`date_trunc('milliseconds', ${videos.updatedAt}) <= ${video.updatedAt.toISOString()}`);
  const minutes = video.history ? HISTORY_STUCK_MINUTES : STUCK_MINUTES;
  return and(eq(videos.id, video.id), lte(videos.updatedAt, new Date(now.getTime() - minutes * MS_PER_MINUTE)));
}

/**
 * Video kẹt "đang render" (job bị huỷ/hết giờ giữa chừng): run GitHub đã kết thúc → trả về hàng đợi ngay; không rõ
 * run thì render đang chạy có nhịp tim mỗi phút, im lặng quá ngưỡng là chắc chắn kẹt → render lại (phần đã làm nằm
 * trong cache .render). Video lịch sử dựng tới 4,5 giờ nên chờ lâu hơn hẳn (xem `isRenderStuck`).
 * Video bóng đá không vào đây: pipeline riêng tự nhận lại bằng khoá khung, hàng đợi chung không dựng được.
 */
export async function requeueStuck() {
  const rendering = await db()
    .select({ id: videos.id, updatedAt: videos.updatedAt, runUrl: videos.runUrl, genre: series.genre, channel: series.channel })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(and(eq(videos.status, "rendering"), sql`${videos.meta}->'compilation' is null`, sql`${videos.meta}->>'historyFinishPending' is distinct from 'true'`, sql`${videos.meta}->'manualEditLease' is null`, withoutRunningLegacyEdit()));
  const now = new Date();
  const sharedRenders = rendering.filter((video) => !isFootballStory(video));
  const judgements = sharedRenders.map(async (video) => ({
    id: video.id,
    runUrl: video.runUrl,
    updatedAt: video.updatedAt,
    history: isHistoryStory(video),
    runTerminated: runEndCountsAsDead({ runTerminated: await renderRunTerminated(video.runUrl), updatedAt: video.updatedAt, now }),
  }));
  const judged = await Promise.all(judgements);
  const deadRows = judged.filter((video) => isRenderDead({ ...video, now }));
  if (!deadRows.length) return;
  // Kiểm lại lúc ghi phòng worker vừa gia hạn nhịp tim hoặc vừa nhận video sau lượt quét.
  const stuck = await db()
    .update(videos)
    .set({ status: "queued", updatedAt: now })
    .where(and(or(...deadRows.map((video) => stillDeadAtWrite(video, now))), eq(videos.status, "rendering"), sql`${videos.meta}->'compilation' is null`, sql`${videos.meta}->>'historyFinishPending' is distinct from 'true'`, sql`${videos.meta}->'manualEditLease' is null`, withoutRunningLegacyEdit()))
    .returning({ id: videos.id });
  for (const v of stuck) console.log(`↻ Video #${v.id} kẹt "đang render" — xếp hàng render lại`);
}
