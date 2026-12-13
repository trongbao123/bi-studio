import { Quaternion, Vector3 } from "three";
import { bankApproachOpacity, coreOpacity, PUFF_MIN_APPROACH_OPACITY, puffBankOpacity, puffFade, puffScreenSize, puffShapeAlpha, PUFF_PEAK_ALPHA, type CloudBankTable } from "@/lib/scene3d/xianxia/cloud-bank";
import type { CameraStation } from "@/lib/scene3d/xianxia/realms/realm-contract";
import type { CloudSpot } from "@/lib/scene3d/xianxia/world-clouds";

const BANK_FORWARD = new Vector3(0, 0, 1);
const WORLD_UP = new Vector3(0, 1, 0);
/** Mật độ noise trung bình của texture puff (`0,6·r + 0,4·r` với r ≈ 0,527) thay cho việc lấy mẫu texture. */
const MEAN_DENSITY = 0.527;
const OPAQUE_ALPHA = 0.9;
const OFFSET_STRIDE = 3;
const HALF = 0.5;
const DEGREES_TO_HALF_RADIANS = Math.PI / 360;
const WIDESCREEN_ASPECT = 16 / 9;
/** Camera của `cloudCoverage` coi như đã bay vào được 40% quãng so với lúc bắt đầu chuyến (khoảng cách bắt đầu = 1/0,6 lần khoảng cách đang xét), tức khối hiện đủ. */
const COVERAGE_START_FACTOR = 1 / 0.6;

/** Lưới tia trên màn hình. */
export type CoverageGrid = { cols: number; rows: number };

type ViewPuff = { across: number; rise: number; depth: number; size: number; fade: number };

/** Puff trong hệ camera: cạnh quad đã giới hạn theo `puffScreenSize`, độ mờ gồm cả hiện dần của khối; puff ở sau camera bị bỏ. */
function toViewPuffs(table: CloudBankTable, bank: CloudSpot, camera: CameraStation, startDistance: number): ViewPuff[] {
  const eye = new Vector3(...camera.position);
  const forward = new Vector3(...camera.target).sub(eye).normalize();
  const right = forward.clone().cross(WORLD_UP).normalize();
  const up = right.clone().cross(forward);
  const orientation = new Quaternion().setFromUnitVectors(BANK_FORWARD, new Vector3(...bank.axis).normalize());
  const center = new Vector3(...bank.center);
  const approach = puffBankOpacity(bankApproachOpacity(eye.distanceTo(center), startDistance));
  const puffs: ViewPuff[] = [];
  for (let index = 0; index < table.sizes.length; index += 1) {
    const world = new Vector3(table.offsets[index * OFFSET_STRIDE], table.offsets[index * OFFSET_STRIDE + 1], table.offsets[index * OFFSET_STRIDE + 2]).applyQuaternion(orientation).add(center);
    const offset = world.sub(eye);
    const depth = offset.dot(forward);
    if (depth <= 0) continue;
    puffs.push({ across: offset.dot(right), rise: offset.dot(up), depth, size: puffScreenSize(table.sizes[index], offset.length()), fade: puffFade(offset.length()) * approach });
  }
  return puffs;
}

/**
 * Tỉ lệ tia (lưới `cols × rows`, qua tâm từng ô trên màn hình 16:9) mà độ đục tích luỹ của các puff ≥ 0,9.
 * Mỗi puff là đĩa hướng về camera ở độ sâu tâm puff, độ đục theo `puffShapeAlpha` (cùng công thức với fragment shader) với mật độ noise trung bình.
 */
export function cloudCoverage(table: CloudBankTable, bank: CloudSpot, camera: CameraStation, grid: CoverageGrid): number {
  const puffs = toViewPuffs(table, bank, camera, new Vector3(...camera.position).distanceTo(new Vector3(...bank.center)) * COVERAGE_START_FACTOR);
  const tanHalfVertical = Math.tan(camera.fov * DEGREES_TO_HALF_RADIANS);
  const aspect = grid.cols / grid.rows;
  let covered = 0;
  for (let row = 0; row < grid.rows; row += 1) {
    for (let col = 0; col < grid.cols; col += 1) {
      const ndcX = ((col + HALF) / grid.cols) * 2 - 1;
      const ndcY = 1 - ((row + HALF) / grid.rows) * 2;
      let clear = 1;
      for (const puff of puffs) {
        const ratio = Math.hypot(ndcX * tanHalfVertical * aspect * puff.depth - puff.across, ndcY * tanHalfVertical * puff.depth - puff.rise) / (puff.size * HALF);
        if (ratio < 1) clear *= 1 - puffShapeAlpha(ratio * ratio, MEAN_DENSITY) * PUFF_PEAK_ALPHA * puff.fade;
      }
      if (1 - clear >= OPAQUE_ALPHA) covered += 1;
    }
  }
  return covered / (grid.cols * grid.rows);
}

/**
 * Tổng diện tích quad của các puff được vẽ, tính theo bội số diện tích màn hình 16:9 (mỗi quad cắt theo khung hình).
 * Puff không được vẽ khi khối chưa hiện dần (`bankApproachOpacity` < `PUFF_MIN_APPROACH_OPACITY`), khi lõi đã che kín (≥ 0,99) hoặc khi `puffFade` = 0.
 */
export function screenAreaRatio(table: CloudBankTable, bank: CloudSpot, camera: CameraStation, startDistance: number): number {
  const distance = new Vector3(...camera.position).distanceTo(new Vector3(...bank.center));
  const isDrawn = bankApproachOpacity(distance, startDistance) >= PUFF_MIN_APPROACH_OPACITY && coreOpacity(distance) < 0.99;
  if (!isDrawn) return 0;
  const tanHalfVertical = Math.tan(camera.fov * DEGREES_TO_HALF_RADIANS);
  let area = 0;
  for (const puff of toViewPuffs(table, bank, camera, startDistance)) {
    if (puff.fade <= 0) continue;
    const halfHeight = tanHalfVertical * puff.depth;
    const halfWidth = halfHeight * WIDESCREEN_ASPECT;
    const clippedWidth = Math.max(0, Math.min(puff.across + puff.size * HALF, halfWidth) - Math.max(puff.across - puff.size * HALF, -halfWidth));
    const clippedHeight = Math.max(0, Math.min(puff.rise + puff.size * HALF, halfHeight) - Math.max(puff.rise - puff.size * HALF, -halfHeight));
    area += (clippedWidth * clippedHeight) / (4 * halfWidth * halfHeight);
  }
  return area;
}
