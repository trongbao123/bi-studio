import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { videos } from "@/db/schema";
import { VoiceGiveUpError, nextVoiceFailStreak, voiceFailureOutcome, type VoiceFailureOutcome } from "./voice-engines-policy";
import { metaPatchSql } from "./video-meta";

/** Về 0 bộ đếm lượt thiếu giọng sau khi đọc giọng thành công; không ghi gì nếu bộ đếm chưa có hoặc đã là 0. */
export async function resetVoiceFailStreak(videoId: number): Promise<void> {
  await db().update(videos).set({ meta: metaPatchSql({ voiceFailStreak: 0 }) })
    .where(and(eq(videos.id, videoId), sql`coalesce(${videos.meta}->>'voiceFailStreak', '0') <> '0'`));
}

/** Giá trị `set` khi chủ kênh tự đưa video về hàng chờ: xoá lỗi và bộ đếm thiếu giọng để lỗi thoáng qua kế tiếp lại được chờ đủ lượt. */
export function manualRequeueValues() {
  return { status: "queued" as const, error: null, updatedAt: new Date(), meta: metaPatchSql({ voiceFailStreak: 0 }) };
}

export type VoiceFailurePlan = VoiceFailureOutcome & { streak: number; metaPatch: { voiceFailStreak: number } };

/** Kế hoạch xử lý một lượt thiếu giọng: bộ đếm mới + chờ tiếp (`queued`) hay dừng chờ chủ kênh (`failed`). */
export function planVoiceFailure(previousStreak: number | undefined): VoiceFailurePlan {
  const streak = nextVoiceFailStreak(previousStreak, true);
  return { ...voiceFailureOutcome(streak), streak, metaPatch: { voiceFailStreak: streak } };
}

/** Lỗi ném ra sau lượt thiếu giọng: chờ tiếp thì giữ nguyên lỗi gốc (thoát mã 0), dừng chờ thì `VoiceGiveUpError` (thoát mã 1). */
export function voiceFailureError(plan: VoiceFailurePlan, cause: Error, label: string): Error {
  if (plan.status === "queued") return cause;
  return new VoiceGiveUpError(`${label} thiếu giọng đọc ${plan.streak} lượt liên tiếp — dừng chờ, cần chủ kênh xem VieNeu`, { cause });
}
