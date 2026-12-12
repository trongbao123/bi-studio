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

/** Vị trí nút (số thực) ứng với `fraction` dọc thân đang hiển thị; nội suy giữa hai nút nên cùng một điểm trên thân với mọi số đốt. */
export function nodeAtFraction(fraction: number, visible: number): number {
  return fraction * (visible - 1);
}

export type NodeOffset = { side: number; up: number; forward: number };

const basis = new Matrix4();
const axisSide = new Vector3();
const axisUp = new Vector3();
const axisForward = new Vector3();

const spineLow = new Vector3();
const spineHigh = new Vector3();
const axisLow = new Vector3();

type NodeSpan = { lower: number; upper: number; blend: number };

function lerpAxis(source: Float64Array, span: NodeSpan, out: Vector3): Vector3 {
  out.fromArray(source, VEC3_STRIDE * span.lower);
  axisLow.fromArray(source, VEC3_STRIDE * span.upper);
  return out.lerp(axisLow, span.blend);
}

/**
 * Đặt `target` tại vị trí `node` (số thực, nội suy giữa hai nút kề) theo hệ trục của xương sống, lệch `offset` (đơn vị thế giới)
 * dọc các trục đó.
 */
export function anchorToNode(target: Object3D, pose: SpinePose, node: number, offset: NodeOffset): void {
  const lower = Math.min(pose.visible - 1, Math.max(0, Math.floor(node)));
  const upper = Math.min(pose.visible - 1, lower + 1);
  const blend = Math.min(1, Math.max(0, node - lower));
  const span: NodeSpan = { lower, upper, blend };
  lerpAxis(pose.frames.forward, span, axisForward).normalize();
  lerpAxis(pose.frames.up, span, axisUp);
  axisUp.addScaledVector(axisForward, -axisUp.dot(axisForward)).normalize();
  axisSide.crossVectors(axisUp, axisForward);
  spineLow.fromArray(pose.spine, VEC3_STRIDE * lower);
  spineHigh.fromArray(pose.spine, VEC3_STRIDE * upper);
  target.position.copy(spineLow.lerp(spineHigh, blend));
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
