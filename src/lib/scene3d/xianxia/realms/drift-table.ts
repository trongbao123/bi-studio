import { MathUtils } from "three";
import { createRandom } from "@/lib/scene3d/random";
import type { Box } from "@/lib/scene3d/xianxia/realms/particles";

/** Khoảng tốc độ nổi (đơn vị/s) và biên độ lắc ngang của một lớp hạt trôi. */
export type DriftMotion = { speed: { min: number; max: number }; sway: number };

export const BUBBLE_MOTION: DriftMotion = { speed: { min: 1.5, max: 3 }, sway: 0.35 };
export const PLANKTON_MOTION: DriftMotion = { speed: { min: 0.05, max: 0.2 }, sway: 0.5 };

/** Thuộc tính instance của hạt trôi: điểm xuất phát (x, y, z mỗi hạt), tốc độ nổi, pha 0..1; dùng thẳng làm thuộc tính GPU. */
export type DriftTable = { readonly starts: Float32Array; readonly speeds: Float32Array; readonly phases: Float32Array };

/** Bảng hạt trôi: điểm xuất phát trong hộp thu vào một biên lắc ngang, tốc độ nổi theo `motion`. */
export function createDriftTable(seed: number, count: number, box: Box, motion: DriftMotion = BUBBLE_MOTION): DriftTable {
  const rand = createRandom(seed + 4417);
  const table: DriftTable = { starts: new Float32Array(count * 3), speeds: new Float32Array(count), phases: new Float32Array(count) };
  for (let index = 0; index < count; index += 1) {
    for (let axis = 0; axis < 3; axis += 1) {
      const margin = axis === 1 ? 0 : motion.sway;
      table.starts[index * 3 + axis] = MathUtils.lerp(box.min[axis] + margin, box.max[axis] - margin, rand());
    }
    table.speeds[index] = MathUtils.lerp(motion.speed.min, motion.speed.max, rand());
    table.phases[index] = rand();
  }
  return table;
}

