import { isAiJobId, type AiJobId } from "@/lib/ai/jobs";
import { FootballAiStep } from "@/lib/football/enums/FootballAiStep.enum";

/** Quyền và tín hiệu huỷ do nơi giữ khung đưa vào. */
export interface AiPermit {
  authorize: () => Promise<void>;
  signal?: AbortSignal;
}

function jobOf(step: FootballAiStep): AiJobId {
  if (!isAiJobId(step)) {
    throw new Error(`Khâu ${step} không tự gọi AI.`);
  }

  return step;
}

/** Cổng trước mỗi lượt AI: kiểm huỷ, hỏi quyền, đếm lượt theo khâu. */
export function createAiGate({ authorize, signal }: AiPermit) {
  const calls: Record<FootballAiStep, number> = {
    [FootballAiStep.EDITORIAL]: 0,
    [FootballAiStep.WRITER]: 0,
    [FootballAiStep.REVIEW]: 0,
  };
  const enter = async (step: FootballAiStep): Promise<void> => {
    signal?.throwIfAborted();
    await authorize();
    signal?.throwIfAborted();
    calls[step] += 1;
  };
  const cancellation = signal ? { signal } : {};

  return { enter, jobOf, calls, cancellation, signal };
}

/** Cổng đã tạo cho một bản tin. */
export type AiGate = ReturnType<typeof createAiGate>;
