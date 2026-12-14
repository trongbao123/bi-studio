/** Chính sách giọng đọc: mọi kênh chỉ dùng bộ máy local (VieNeu), hết bộ máy thì video chờ lượt sau có trần. */

/** Số lượt liên tiếp không có giọng thì dừng chờ và báo chủ kênh. */
export const MAX_VOICE_FAIL_STREAK = 3;

/** Không bộ máy giọng local nào chạy được; KHÔNG kế thừa QuotaExhaustedError để không lẫn với hết lượt AI. */
export class VoiceUnavailableError extends Error {}

/** Giọng không dùng được quá `MAX_VOICE_FAIL_STREAK` lượt liên tiếp — việc dựng bỏ cuộc, thoát mã khác 0. */
export class VoiceGiveUpError extends Error {}

export type VoiceFailureOutcome = { status: "queued" | "failed"; needsOwner: boolean; notifyOwner: boolean };

/** Số lượt thiếu giọng liên tiếp sau lượt này: lỗi cộng thêm 1, đọc thành công về 0. */
export function nextVoiceFailStreak(previous: number | undefined, voiceFailed: boolean): number {
  if (!voiceFailed) return 0;
  return (previous ?? 0) + 1;
}

/** Số lượt thiếu giọng liên tiếp `streak` (đã tính lượt này) quyết định video chờ tiếp hay dừng chờ chủ kênh. */
export function voiceFailureOutcome(streak: number): VoiceFailureOutcome {
  if (streak < MAX_VOICE_FAIL_STREAK) return { status: "queued", needsOwner: false, notifyOwner: false };
  return { status: "failed", needsOwner: true, notifyOwner: true };
}

export type NarrateUsingEnginesInput<E, R> = {
  engines: readonly E[];
  attempt: (engine: E) => Promise<R>;
  /** Gọi khi một bộ máy không dùng được và sắp thử bộ kế tiếp. */
  onSkipped?: (engine: E, error: VoiceUnavailableError) => void;
};

/**
 * Thử lần lượt từng bộ máy giọng; bộ máy nào ném `VoiceUnavailableError` thì sang bộ kế. Hết bộ máy (hoặc danh sách rỗng)
 * ném `VoiceUnavailableError` — KHÔNG có đường rơi sang giọng cloud. Lỗi khác ném nguyên.
 */
export async function narrateUsingEngines<E, R>({ engines, attempt, onSkipped }: NarrateUsingEnginesInput<E, R>): Promise<{ engine: E; result: R }> {
  const reasons: string[] = [];
  for (const engine of engines) {
    try {
      return { engine, result: await attempt(engine) };
    } catch (error) {
      if (!(error instanceof VoiceUnavailableError)) throw error;
      reasons.push(error.message);
      onSkipped?.(engine, error);
    }
  }
  throw new VoiceUnavailableError(reasons.length ? `Không bộ máy giọng nào dùng được: ${reasons.join(" | ")}` : "Không có bộ máy giọng local nào được bật");
}
