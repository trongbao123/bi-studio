const DEFAULT_WINDOW_MS = 2000;
const DEFAULT_MAX_AVG_MS = 20;
const DEFAULT_STALL_MS = 250;

export type GovernorOptions = { windowMs?: number; maxAvgMs?: number; stallMs?: number };

export type Governor = {
  /** true = trung bình cửa sổ vừa đủ vượt ngưỡng, cần hạ bậc chất lượng. */
  sample(nowMs: number): boolean;
  reset(): void;
};

export function createGovernor(opts: GovernorOptions = {}): Governor {
  const windowMs = opts.windowMs ?? DEFAULT_WINDOW_MS;
  const maxAvgMs = opts.maxAvgMs ?? DEFAULT_MAX_AVG_MS;
  const stallMs = opts.stallMs ?? DEFAULT_STALL_MS;
  let lastMs = -1;
  let accMs = 0;
  let frames = 0;

  const clearWindow = (): void => {
    accMs = 0;
    frames = 0;
  };

  return {
    sample(nowMs) {
      const deltaMs = lastMs >= 0 ? nowMs - lastMs : 0;
      lastMs = nowMs;
      if (deltaMs <= 0 || deltaMs > stallMs) return false;
      accMs += deltaMs;
      frames += 1;
      if (accMs < windowMs) return false;
      const slow = accMs / frames > maxAvgMs;
      clearWindow();
      return slow;
    },
    reset() {
      lastMs = -1;
      clearWindow();
    },
  };
}
