import type { Vec3 } from "@/lib/scene3d/xianxia/flight-path";

const VEC3_STRIDE = 3;
const HEAD_PROBE_FRACTION = 0.1;
const TRUNK_SLAB = { from: 0.35, to: 0.65 } as const;
const WORLD_UP_AXIS = 1;
const FALLBACK_UP_AXIS = 2;

export type HeadEnd = "min" | "max";

/** Hệ trục thân đã chuẩn hoá: `origin` là điểm mõm trên tâm tiết diện; đỉnh p = origin + side·u + up·v − forward·behind. */
export type BodyAxis = { forward: Vec3; up: Vec3; side: Vec3; length: number; origin: Vec3 };

type Extent = { min: Vec3; max: Vec3 };

function extentOf(positions: ArrayLike<number>): Extent {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let slot = 0; slot < positions.length; slot++) {
    const axis = slot % VEC3_STRIDE;
    min[axis] = Math.min(min[axis], positions[slot]);
    max[axis] = Math.max(max[axis], positions[slot]);
  }
  return { min, max };
}

function unitAxis(index: number, sign: number): Vec3 {
  const direction: Vec3 = [0, 0, 0];
  direction[index] = sign;
  return direction;
}

function cross(left: Vec3, right: Vec3): Vec3 {
  return [left[1] * right[2] - left[2] * right[1], left[2] * right[0] - left[0] * right[2], left[0] * right[1] - left[1] * right[0]];
}

function denserEnd(positions: ArrayLike<number>, axis: number, extent: Extent): HeadEnd {
  const probe = (extent.max[axis] - extent.min[axis]) * HEAD_PROBE_FRACTION;
  let nearMin = 0;
  let nearMax = 0;
  for (let slot = axis; slot < positions.length; slot += VEC3_STRIDE) {
    if (positions[slot] <= extent.min[axis] + probe) nearMin++;
    if (positions[slot] >= extent.max[axis] - probe) nearMax++;
  }
  return nearMax >= nearMin ? "max" : "min";
}

/** Trung vị toạ độ `axis` của các đỉnh nằm ở đoạn giữa thân: tâm tiết diện của thân chính, không tính sừng/lụa/chân. */
type TrunkAxes = { along: number; across: number };

function trunkCentre(positions: ArrayLike<number>, axes: TrunkAxes, extent: Extent): number {
  const low = extent.min[axes.along] + TRUNK_SLAB.from * (extent.max[axes.along] - extent.min[axes.along]);
  const high = extent.min[axes.along] + TRUNK_SLAB.to * (extent.max[axes.along] - extent.min[axes.along]);
  const across: number[] = [];
  for (let slot = 0; slot < positions.length; slot += VEC3_STRIDE) {
    if (positions[slot + axes.along] >= low && positions[slot + axes.along] <= high) across.push(positions[slot + axes.across]);
  }
  if (across.length === 0) return (extent.max[axes.across] + extent.min[axes.across]) / 2;
  across.sort((left, right) => left - right);
  return across[Math.floor(across.length / 2)];
}

/**
 * Tìm hệ trục thân của mô hình nằm dọc: trục dọc thân là trục có kích thước lớn nhất, hướng lên là trục Y
 * (hoặc Z khi thân nằm dọc Y), hướng ngang = lên × tiến; tâm chiều ngang là giữa hộp bao, tâm chiều lên là trung vị đoạn giữa thân.
 *
 * @param headEnd Đầu nằm ở đầu `min` hay `max` của trục dọc thân; bỏ trống thì lấy phía có nhiều đỉnh hơn.
 */
export function analyzeBodyAxis(positions: ArrayLike<number>, headEnd?: HeadEnd): BodyAxis {
  const extent = extentOf(positions);
  const sizes = extent.max.map((high, axis) => high - extent.min[axis]);
  const longAxis = sizes.indexOf(Math.max(...sizes));
  const end = headEnd ?? denserEnd(positions, longAxis, extent);
  const forwardSign = end === "max" ? 1 : -1;
  const upAxis = longAxis === WORLD_UP_AXIS ? FALLBACK_UP_AXIS : WORLD_UP_AXIS;
  const forward = unitAxis(longAxis, forwardSign);
  const up = unitAxis(upAxis, 1);
  const origin: Vec3 = extent.max.map((high, axis) => (high + extent.min[axis]) / 2) as Vec3;
  origin[upAxis] = trunkCentre(positions, { along: longAxis, across: upAxis }, extent);
  origin[longAxis] = end === "max" ? extent.max[longAxis] : extent.min[longAxis];
  return { forward, up, side: cross(up, forward), length: sizes[longAxis], origin };
}

function dot(vector: ArrayLike<number>, offset: number, axis: Vec3): number {
  return vector[offset] * axis[0] + vector[offset + 1] * axis[1] + vector[offset + 2] * axis[2];
}

/**
 * Đổi đỉnh sang toạ độ thân `(sau-đầu, ngang, lên)` nhân `scale`: `sau-đầu` là quãng đường từ mõm lùi về đuôi (đầu = 0,
 * đuôi = `length · scale`); ngang/lên tính từ tâm tiết diện.
 */
export function toBodyCoordinates(positions: ArrayLike<number>, axis: BodyAxis, scale: number): Float32Array {
  const baked = new Float32Array(positions.length);
  const offset: Vec3 = [0, 0, 0];
  for (let slot = 0; slot < positions.length; slot += VEC3_STRIDE) {
    for (let component = 0; component < VEC3_STRIDE; component++) offset[component] = positions[slot + component] - axis.origin[component];
    baked[slot] = -dot(offset, 0, axis.forward) * scale;
    baked[slot + 1] = dot(offset, 0, axis.side) * scale;
    baked[slot + 2] = dot(offset, 0, axis.up) * scale;
  }
  return baked;
}

/** Đổi pháp tuyến sang thành phần `(hướng đầu, ngang, lên)` của hệ trục thân. */
export function toBodyNormals(normals: ArrayLike<number>, axis: BodyAxis): Float32Array {
  const baked = new Float32Array(normals.length);
  for (let slot = 0; slot < normals.length; slot += VEC3_STRIDE) {
    baked[slot] = dot(normals, slot, axis.forward);
    baked[slot + 1] = dot(normals, slot, axis.side);
    baked[slot + 2] = dot(normals, slot, axis.up);
  }
  return baked;
}
