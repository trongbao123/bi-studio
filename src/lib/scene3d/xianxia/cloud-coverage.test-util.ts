import { Quaternion, Vector3 } from "three";
import { bankApproachOpacity, puffFade, PUFF_PEAK_ALPHA, type CloudBankTable } from "@/lib/scene3d/xianxia/cloud-bank";
import type { Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import type { CameraStation } from "@/lib/scene3d/xianxia/realms/realm-contract";

const BANK_FORWARD = new Vector3(0, 0, 1);
const WORLD_UP = new Vector3(0, 1, 0);
/** Mật độ noise trung bình thay cho texture khi tính độ đục (cùng công thức `body * (0,5 + 0,9 * mật độ)` của shader). */
const MEAN_DENSITY = 0.5;
const ALPHA_RAMP = { from: 0.1, to: 0.8 } as const;
const BODY_DENSITY = { floor: 0.5, gain: 0.9 } as const;
const OPAQUE_ALPHA = 0.9;
const OFFSET_STRIDE = 3;
const HALF = 0.5;
const DEGREES_TO_HALF_RADIANS = Math.PI / 360;

const smoothstep = (edge0: number, edge1: number, value: number): number => {
  const ratio = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return ratio * ratio * (3 - 2 * ratio);
};

/** Tâm và trục bay của khối mây trong toạ độ thế giới. */
export type CloudPlacement = { center: Vec3; axis: Vec3 };
/** Lưới tia trên màn hình. */
export type CoverageGrid = { cols: number; rows: number };

type ViewPuff = { across: number; rise: number; depth: number; radius: number; fade: number };

function toViewPuffs(table: CloudBankTable, bank: CloudPlacement, camera: CameraStation): ViewPuff[] {
  const eye = new Vector3(...camera.position);
  const forward = new Vector3(...camera.target).sub(eye).normalize();
  const right = forward.clone().cross(WORLD_UP).normalize();
  const up = right.clone().cross(forward);
  const orientation = new Quaternion().setFromUnitVectors(BANK_FORWARD, new Vector3(...bank.axis).normalize());
  const center = new Vector3(...bank.center);
  const approach = bankApproachOpacity(eye.distanceTo(center));
  const puffs: ViewPuff[] = [];
  for (let index = 0; index < table.sizes.length; index += 1) {
    const world = new Vector3(table.offsets[index * OFFSET_STRIDE], table.offsets[index * OFFSET_STRIDE + 1], table.offsets[index * OFFSET_STRIDE + 2]).applyQuaternion(orientation).add(center);
    const offset = world.sub(eye);
    const depth = offset.dot(forward);
    if (depth <= 0) continue;
    puffs.push({ across: offset.dot(right), rise: offset.dot(up), depth, radius: table.sizes[index] * HALF, fade: puffFade(offset.length()) * approach });
  }
  return puffs;
}

function puffAlphaAt(ratio: number, fade: number): number {
  const body = Math.sqrt(1 - ratio * ratio);
  return smoothstep(ALPHA_RAMP.from, ALPHA_RAMP.to, body * (BODY_DENSITY.floor + BODY_DENSITY.gain * MEAN_DENSITY)) * PUFF_PEAK_ALPHA * fade;
}

/**
 * Tỉ lệ tia (lưới `cols × rows`, qua tâm từng ô trên màn hình 16:9) mà độ đục tích luỹ của các puff ≥ 0,9.
 * Mỗi puff là đĩa hướng về camera bán kính `size/2` ở độ sâu tâm puff; độ đục theo công thức của shader với mật độ noise trung bình.
 */
export function cloudCoverage(table: CloudBankTable, bank: CloudPlacement, camera: CameraStation, grid: CoverageGrid): number {
  const puffs = toViewPuffs(table, bank, camera);
  const tanHalfVertical = Math.tan(camera.fov * DEGREES_TO_HALF_RADIANS);
  const aspect = grid.cols / grid.rows;
  let covered = 0;
  for (let row = 0; row < grid.rows; row += 1) {
    for (let col = 0; col < grid.cols; col += 1) {
      const ndcX = ((col + HALF) / grid.cols) * 2 - 1;
      const ndcY = 1 - ((row + HALF) / grid.rows) * 2;
      let clear = 1;
      for (const puff of puffs) {
        const ratio = Math.hypot(ndcX * tanHalfVertical * aspect * puff.depth - puff.across, ndcY * tanHalfVertical * puff.depth - puff.rise) / puff.radius;
        if (ratio < 1) clear *= 1 - puffAlphaAt(ratio, puff.fade);
      }
      if (1 - clear >= OPAQUE_ALPHA) covered += 1;
    }
  }
  return covered / (grid.cols * grid.rows);
}
