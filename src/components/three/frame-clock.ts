/** Bước thế giới tối đa mỗi khung (giây); tab ẩn lâu quay lại không làm thế giới nhảy vọt. */
export const MAX_STEP_SEC = 0.1;

/** Dung sai (ms) khi so nhịp màn hình với hạn vẽ kế tiếp. */
const GATE_TOLERANCE_MS = 2;
const MS_PER_SEC = 1000;

export type FrameClock = {
  /** Trả thời gian thế giới (giây) sau khi cộng bước đã kẹp của khung này. */
  advance(nowMs: number): number;
  reset(): void;
};

export function createFrameClock(maxStepSec: number = MAX_STEP_SEC): FrameClock {
  let lastMs = -1;
  let worldSec = 0;
  return {
    advance(nowMs) {
      if (lastMs >= 0) worldSec += Math.min(Math.max(nowMs - lastMs, 0) / MS_PER_SEC, maxStepSec);
      lastMs = nowMs;
      return worldSec;
    },
    reset() {
      lastMs = -1;
      worldSec = 0;
    },
  };
}

export type FrameGate = {
  shouldRender(nowMs: number): boolean;
  reset(): void;
};

/** Cổng giới hạn fps bằng bộ tích luỹ hạn: không trôi nhịp, không vẽ dồn sau khung trễ. */
export function createFrameGate(fps: number): FrameGate {
  if (!Number.isFinite(fps) || fps <= 0) throw new RangeError(`fps phải là số dương hữu hạn, nhận ${fps}`);
  const intervalMs = MS_PER_SEC / fps;
  let dueMs = -Infinity;
  return {
    shouldRender(nowMs) {
      if (nowMs + GATE_TOLERANCE_MS < dueMs) return false;
      const lateMs = nowMs - dueMs;
      dueMs = lateMs > intervalMs ? nowMs + intervalMs : dueMs + intervalMs;
      return true;
    },
    reset() {
      dueMs = -Infinity;
    },
  };
}
