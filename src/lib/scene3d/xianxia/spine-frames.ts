import { Vector3 } from "three";
import type { Frames } from "@/lib/scene3d/xianxia/dragon-shape";

const VEC3_STRIDE = 3;
const EPSILON = 1e-9;
const DEFAULT_FORWARD = new Vector3(0, 0, 1);
const SIDE_AXIS_FALLBACK = new Vector3(1, 0, 0);
const WORLD_UP = new Vector3(0, 1, 0);

const [frameForward, frameUp, frameSide, previousForward, previousUp] = Array.from({ length: 5 }, () => new Vector3());

function rejectFromForward(candidate: Vector3, forward: Vector3): Vector3 {
  return candidate.addScaledVector(forward, -candidate.dot(forward));
}

/** Hướng lên vuông góc `forward`: ưu tiên trục Y thế giới, rồi hướng lên của nút trước, cuối cùng trục X. */
export function resolveUp(forward: Vector3, fallbackUp: Vector3, out: Vector3): Vector3 {
  for (const candidate of [WORLD_UP, fallbackUp, SIDE_AXIS_FALLBACK]) {
    rejectFromForward(out.copy(candidate), forward);
    if (out.lengthSq() > EPSILON) return out.normalize();
  }
  return out.copy(WORLD_UP);
}

/**
 * Hướng tiến, hướng lên và hướng ngang (tay phải: side = up × forward) tại từng đốt.
 *
 * @remarks Khi hướng tiến suy biến (hai nút trùng nhau) hoặc song song trục Y, dùng khung của nút trước làm dự phòng.
 */
export function computeFrames(spine: Float64Array, count: number, frames: Frames): void {
  previousForward.copy(DEFAULT_FORWARD);
  previousUp.copy(WORLD_UP);
  for (let node = 0; node < count; node++) {
    const ahead = VEC3_STRIDE * Math.max(0, node - 1);
    const behind = VEC3_STRIDE * Math.min(count - 1, node + 1);
    frameForward.set(spine[ahead] - spine[behind], spine[ahead + 1] - spine[behind + 1], spine[ahead + 2] - spine[behind + 2]);
    if (frameForward.lengthSq() > EPSILON) frameForward.normalize();
    else frameForward.copy(previousForward);
    resolveUp(frameForward, previousUp, frameUp);
    frameSide.crossVectors(frameUp, frameForward);
    frameForward.toArray(frames.forward, VEC3_STRIDE * node);
    frameUp.toArray(frames.up, VEC3_STRIDE * node);
    frameSide.toArray(frames.side, VEC3_STRIDE * node);
    previousForward.copy(frameForward);
    previousUp.copy(frameUp);
  }
}

/** Hình sóng uốn thân: biên độ (đơn vị thế giới), đoạn đầu tăng dần (đơn vị thế giới), tần số theo quãng đường (rad/đơn vị) và theo thời gian (rad/giây). */
export type WaveShape = { amplitude: number; rampLength: number; radPerUnit: number; radPerSec: number };

type WaveSpec = { count: number; spacing: number; tSec: number; shape: WaveShape };

/** Uốn thân hình sin sang ngang theo quãng đường dọc thân (đơn vị thế giới); biên độ 0 tại đầu. */
export function applyBodyWave(spine: Float64Array, wave: WaveSpec, frames: Frames): void {
  const { amplitude, rampLength, radPerUnit, radPerSec } = wave.shape;
  for (let node = 1; node < wave.count; node++) {
    const distanceAlongBody = node * wave.spacing;
    const ramp = Math.min(1, distanceAlongBody / rampLength);
    const offset = amplitude * ramp * Math.sin(distanceAlongBody * radPerUnit - wave.tSec * radPerSec);
    for (let axis = 0; axis < VEC3_STRIDE; axis++) spine[VEC3_STRIDE * node + axis] += frames.side[VEC3_STRIDE * node + axis] * offset;
  }
}
