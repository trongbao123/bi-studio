import { and, eq, gt, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, crewJobs, videos } from "@/db/schema";
import { metaWithoutKeysSql } from "@/../pipeline/video-meta";
import { hasUnresolvedOpeningGate } from "./opening-gate";

/** Chương không được ghi gì quá ngần này thì coi là lượt viết đã chết (runner bị huỷ) và cho bỏ khoá. */
const REWRITE_STALL_MINUTES = 30;
const MS_PER_MINUTE = 60_000;
export const REWRITE_STALL_MS = REWRITE_STALL_MINUTES * MS_PER_MINUTE;

const WRITING_ROLES = ["writer", "critic"] as const;

/** Đầu vào `rewriteLockReleaseVerdict`: tín hiệu "chương còn đang viết dở không" của một video đang bị khoá viết lại. */
export type RewriteLockInput = {
  content: string;
  /** Cổng mở đầu/kịch bản đang chặn (`blocked`/`pending`): viết xong, chỉ chờ chủ kênh xem. */
  gateUnresolved: boolean;
  /** Có lượt writer/critic của chương đang chạy. */
  writerBusy: boolean;
  /** Thời gian từ lần ghi chương gần nhất. */
  idleMs: number;
};

export type RewriteLockVerdict = { allowed: true } | { allowed: false; reason: string };

/** Bỏ khoá chỉ khi chương có nội dung và không ở giữa lượt viết — bỏ sớm thì render nhận video và dựng truyện rỗng/dở. */
export function rewriteLockReleaseVerdict({ content, gateUnresolved, writerBusy, idleMs }: RewriteLockInput): RewriteLockVerdict {
  if (!content.trim()) return { allowed: false, reason: "Chương đang trống — truyện chưa viết xong, bỏ khoá lúc này sẽ dựng truyện rỗng." };
  if (writerBusy) return { allowed: false, reason: "Đang có lượt viết/chấm kịch bản của chương này — chờ xong rồi bỏ khoá." };
  if (gateUnresolved || idleMs >= REWRITE_STALL_MS) return { allowed: true };
  return { allowed: false, reason: "Chương vừa được ghi gần đây, truyện có thể đang viết dở — chờ ít phút rồi thử lại." };
}

async function loadLockState(videoId: number) {
  const [row] = await db()
    .select({ chapterId: chapters.id, content: chapters.content, openingGate: chapters.openingGate, updatedAt: chapters.updatedAt, locked: sql<boolean>`coalesce(${videos.meta}->>'slimRewriting' = 'true', false)` })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .where(eq(videos.id, videoId));
  return row ?? null;
}

async function hasRunningWriter(chapterId: number, now: number): Promise<boolean> {
  const [job] = await db()
    .select({ id: crewJobs.id })
    .from(crewJobs)
    .where(and(eq(crewJobs.chapterId, chapterId), inArray(crewJobs.role, [...WRITING_ROLES]), eq(crewJobs.status, "running"), gt(crewJobs.startedAt, new Date(now - REWRITE_STALL_MS))))
    .limit(1);
  return Boolean(job);
}

/**
 * Bỏ khoá `slimRewriting` của video nếu chương không ở giữa lượt viết. Chỉ UPDATE khi cờ còn bật;
 * ném lỗi tiếng Việt khi không được bỏ hoặc không còn gì để bỏ.
 */
export async function releaseRewriteLock(videoId: number): Promise<void> {
  const state = await loadLockState(videoId);
  if (!state) throw new Error("Không tìm thấy video.");
  if (!state.locked) throw new Error("Video không còn bị khoá — tải lại trang.");
  const now = Date.now();
  const verdict = rewriteLockReleaseVerdict({
    content: state.content,
    gateUnresolved: hasUnresolvedOpeningGate([state]),
    writerBusy: await hasRunningWriter(state.chapterId, now),
    idleMs: now - state.updatedAt.getTime(),
  });
  if (!verdict.allowed) throw new Error(verdict.reason);
  const released = await db()
    .update(videos)
    .set({ meta: metaWithoutKeysSql(["slimRewriting"]) })
    .where(and(eq(videos.id, videoId), sql`${videos.meta}->>'slimRewriting' = 'true'`))
    .returning({ id: videos.id });
  if (!released.length) throw new Error("Video không còn bị khoá — tải lại trang.");
}
