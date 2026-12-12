import { Matrix4, Quaternion, Vector3, type Object3D } from "three";

export const DRAGON_PALETTE = { deep: 0x123a99, mid: 0x2f7bff, cyan: 0x62e6ff, ice: 0xe2f9ff, gold: 0xf6c84c, ivory: 0xe9dcc0 } as const;

export const BODY_RADIUS = 0.9;
export const TAIL_RADIUS_RATIO = 0.15;
export const PECTORAL_FIN_FRACTION = 0.25;
export const FRONT_LEG_FRACTION = 0.33;
export const HIND_LEG_FRACTION = 0.66;

/** Nửa độ dài một đốt thân, tính theo khoảng cách giữa hai nút (đốt gối lên nhau để thân liền mạch). */
export const SEGMENT_HALF_NODES = 0.85;

const TAPER_EXPONENT = 1.15;
const VEC3_STRIDE = 3;

export type Frames = { forward: Float64Array; up: Float64Array; side: Float64Array };

/** Xương sống đã dựng cho một khung: toạ độ nút, hệ trục tại nút và số nút đang hiển thị. */
export type SpinePose = { spine: Float64Array; frames: Frames; visible: number };

/** Bán kính thân tại vị trí `fraction` (0 = đầu, 1 = đuôi); giảm đơn điệu từ `BODY_RADIUS` xuống `TAIL_RADIUS_RATIO` lần. */
export function bodyRadiusAt(fraction: number): number {
  const clamped = Math.min(1, Math.max(0, fraction));
  return BODY_RADIUS * (TAIL_RADIUS_RATIO + (1 - TAIL_RADIUS_RATIO) * Math.pow(1 - clamped, TAPER_EXPONENT));
}

/** Chỉ số nút gần nhất với vị trí `fraction` dọc thân đang hiển thị. */
export function nodeAtFraction(fraction: number, visible: number): number {
  return Math.round(fraction * (visible - 1));
}

export type NodeOffset = { side: number; up: number; forward: number };

const basis = new Matrix4();
const axisSide = new Vector3();
const axisUp = new Vector3();
const axisForward = new Vector3();

/** Đặt `target` tại nút `node` theo hệ trục của nút, lệch `offset` (đơn vị thế giới) dọc các trục đó. */
export function anchorToNode(target: Object3D, pose: SpinePose, node: number, offset: NodeOffset): void {
  const at = VEC3_STRIDE * node;
  axisSide.fromArray(pose.frames.side, at);
  axisUp.fromArray(pose.frames.up, at);
  axisForward.fromArray(pose.frames.forward, at);
  target.position.fromArray(pose.spine, at);
  target.position.addScaledVector(axisSide, offset.side).addScaledVector(axisUp, offset.up).addScaledVector(axisForward, offset.forward);
  basis.makeBasis(axisSide, axisUp, axisForward);
  target.quaternion.setFromRotationMatrix(basis);
}

const spare = new Quaternion();

/** Xoay `target` thêm `radians` quanh trục cục bộ x/y/z mà không cấp phát. */
export function swingAround(target: Object3D, axis: "x" | "y" | "z", radians: number): void {
  spare.setFromAxisAngle(AXES[axis], radians);
  target.quaternion.multiply(spare);
}

const AXES = { x: new Vector3(1, 0, 0), y: new Vector3(0, 1, 0), z: new Vector3(0, 0, 1) } as const;
