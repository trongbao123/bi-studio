import { and, eq, gt, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, crewJobs, videos } from "@/db/schema";
import { metaWithoutKeysSql } from "@/../pipeline/video-meta";
import { REWRITING_ROLES, rewriteProgressOf, type RewriteProgress, type RewriteProgressInput } from "./rewrite-state";

const CREW_JOB_FRESH_MINUTES = 30;
const MS_PER_MINUTE = 60_000;
const CREW_JOB_FRESH_MS = CREW_JOB_FRESH_MINUTES * MS_PER_MINUTE;
const PENDING_CLEANUP_REASON = "Chưa xoá xong ảnh truyện cũ — bấm Dọn ảnh cũ.";
const RUNNING_REASON = "Đang có lượt viết/chấm kịch bản của chương này — chờ xong rồi bỏ khoá.";
const UNFINISHED_REASON = "Truyện đang viết dở — chờ viết xong, hoặc chạy lại Viết lại truyện.";

/** Đầu vào `rewriteLockReleaseVerdict`: tín hiệu "chương đã viết xong chưa" của một video đang bị khoá viết lại. */
export type RewriteLockInput = RewriteProgressInput & {
  /** `meta.pendingAssetCleanup`: ảnh truyện cũ chưa xoá xong. */
  pendingCleanup: boolean;
};

export type RewriteLockVerdict = { allowed: true } | { allowed: false; reason: string };

/** Bỏ khoá chỉ khi chương đã viết xong (`draft`, có nội dung) và không có lượt viết/chấm nào đang chạy — bỏ sớm thì render dựng truyện dở. */
export function rewriteLockReleaseVerdict({ pendingCleanup, ...progress }: RewriteLockInput): RewriteLockVerdict {
  if (pendingCleanup) return { allowed: false, reason: PENDING_CLEANUP_REASON };
  const state = rewriteProgressOf(progress);
  if (state === "finished") return { allowed: true };
  return { allowed: false, reason: state === "running" ? RUNNING_REASON : UNFINISHED_REASON };
}

async function loadLockState(videoId: number) {
  const [row] = await db()
    .select({ chapterId: chapters.id, content: chapters.content, status: chapters.status, locked: sql<boolean>`coalesce(${videos.meta}->>'slimRewriting' = 'true', false)`, pendingCleanup: sql<boolean>`coalesce(${videos.meta}->>'pendingAssetCleanup' = 'true', false)` })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .where(eq(videos.id, videoId));
  return row ?? null;
}

async function hasRunningWriter(chapterId: number, now: number): Promise<boolean> {
  const [job] = await db()
    .select({ id: crewJobs.id })
    .from(crewJobs)
    .where(and(eq(crewJobs.chapterId, chapterId), inArray(crewJobs.role, [...REWRITING_ROLES]), eq(crewJobs.status, "running"), gt(crewJobs.startedAt, new Date(now - CREW_JOB_FRESH_MS))))
    .limit(1);
  return Boolean(job);
}

/** Tiến độ viết lại truyện của video (chương + lượt đang chạy); null khi không tìm thấy video. */
export async function loadRewriteProgress(videoId: number): Promise<RewriteProgress | null> {
  const state = await loadLockState(videoId);
  if (!state) return null;
  return rewriteProgressOf({ content: state.content, chapterStatus: state.status, writerBusy: await hasRunningWriter(state.chapterId, Date.now()) });
}

/** Như `loadRewriteProgress` nhưng chỉ tra DB khi video còn cờ dọn ảnh cũ (các trang khác không cần); không cờ thì null. */
export async function rewriteProgressIfPending(videoId: number, pendingAssetCleanup: boolean): Promise<RewriteProgress | null> {
  return pendingAssetCleanup ? loadRewriteProgress(videoId) : null;
}

/**
 * Bỏ khoá `slimRewriting' của video nếu chương không ở giữa lượt viết. Chỉ UPDATE khi cờ còn bật;
 * ném lỗi tiếng Việt khi không được bỏ hoặc không còn gì để bỏ.
 */
export async function releaseRewriteLock(videoId: number): Promise<void> {
  const state = await loadLockState(videoId);
  if (!state) throw new Error("Không tìm thấy video.");
  if (!state.locked) throw new Error("Video không còn bị khoá — tải lại trang.");
  const now = Date.now();
  const verdict = rewriteLockReleaseVerdict({
    content: state.content,
    chapterStatus: state.status,
    pendingCleanup: state.pendingCleanup,
    writerBusy: await hasRunningWriter(state.chapterId, now),
  });
  if (!verdict.allowed) throw new Error(verdict.reason);
  const released = await db()
    .update(videos)
    .set({ meta: metaWithoutKeysSql(["slimRewriting"]) })
    .where(and(eq(videos.id, videoId), sql`${videos.meta}->>'slimRewriting' = 'true'`))
    .returning({ id: videos.id });
  if (!released.length) throw new Error("Video không còn bị khoá — tải lại trang.");
}
