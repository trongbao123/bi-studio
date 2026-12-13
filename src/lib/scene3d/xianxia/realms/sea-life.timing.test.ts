import { describe, expect, it } from "vitest";
import { createSeaLife } from "@/lib/scene3d/xianxia/realms/sea-life";

const SEED = 9;
const FRAMES = 600;
const ROUNDS = 5;
const FRAME_STEP_SEC = 1 / 60;
const UPDATE_BUDGET_MS = 0.5;
const TOLERANCE = 1.25;

describe("thời gian sinh vật biển", () => {
  it(`update(t) trung bình ≤ ${UPDATE_BUDGET_MS} ms (dung sai ${TOLERANCE}) trên ${FRAMES} khung, trung vị ${ROUNDS} vòng`, () => {
    const atmosphere = createSeaLife({ seed: SEED, time: { value: 0 } });
    const averages = Array.from({ length: ROUNDS }, (_, round) => {
      const start = performance.now();
      for (let frame = 0; frame < FRAMES; frame += 1) atmosphere.update((round * FRAMES + frame) * FRAME_STEP_SEC);
      return (performance.now() - start) / FRAMES;
    }).sort((first, second) => first - second);
    expect(averages[Math.floor(ROUNDS / 2)]).toBeLessThanOrEqual(UPDATE_BUDGET_MS * TOLERANCE);
  });
});
