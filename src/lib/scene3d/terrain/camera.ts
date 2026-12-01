// Máy quay tất định theo (khung, tổng khung): hold (đứng yên, ôm cả tuyến), push (đẩy chậm vào), pan (cảnh rộng → hạ xuống bay theo
// đầu mũi tên — port từ kaggle/terrain/scene.py). Thuần dữ liệu, không phụ thuộc three nên test được dưới Node.
import type { TerrainCameraMode } from "./config";

export type Vec3 = { x: number; y: number; z: number };
export type CameraPose = { position: Vec3; target: Vec3 };

/** Mũi tên bắt đầu mọc / mọc xong, theo tỉ lệ tổng thời lượng (Kaggle: khung 30 → 180 trên 225). */
export const ARROW_START = 30 / 225;
export const ARROW_END = 180 / 225;
/** Pan: từ cảnh rộng hạ xuống bám đầu mũi tên trong khoảng này của thời lượng (Kaggle: khung 10 → 60 trên 225). */
const FOLLOW_BLEND_START = 10 / 225;
const FOLLOW_BLEND_END = 60 / 225;
/** Quy mô cảnh theo độ dài tuyến (đơn vị cảnh): tuyến càng dài máy quay/mũi tên/nhãn càng to. */
const SCALE_REF_SPAN = 100;
const SCALE_MIN = 0.7;
const SCALE_MAX = 3;
/** Chiều ngang cảnh rộng ở khoảng cách mặc định (≈ 2·67·tan(29°)) để tính hold ôm hết tuyến. */
const HOLD_VIEW_WIDTH = 75;
const HOLD_FRAMING = 1.15;
const HOLD_MIN_SCALE = 0.5;
const WIDE_HEAD_AT = 0.4;
/** Độ lệch máy quay so với điểm nhìn, ở quy mô 1 (X đông, Y lên, Z nam). */
const WIDE_OFFSET: Vec3 = { x: -8, y: 42, z: 52 };
const FOLLOW_OFFSET: Vec3 = { x: -9, y: 28, z: 40 };
const FOLLOW_LOOK_AHEAD: Vec3 = { x: 0, y: 0, z: -9 };
const PUSH_FROM = 1.25;
const PUSH_TO = 0.75;

export type CameraRig = {
  mode: TerrainCameraMode;
  totalFrames: number;
  /** Điểm trên tuyến theo tỉ lệ độ dài 0..1. */
  headAt(t: number): Vec3;
  /** Tâm bao của tuyến. */
  center: Vec3;
  /** Cạnh dài nhất của khung bao tuyến (đơn vị cảnh). */
  span: number;
};

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const mix = (a: Vec3, b: Vec3, k: number): Vec3 => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k) });
const offset = (p: Vec3, d: Vec3, k: number): Vec3 => ({ x: p.x + d.x * k, y: p.y + d.y * k, z: p.z + d.z * k });

/** Quy mô cảnh từ độ dài tuyến. */
export function sceneScale(span: number): number {
  return Math.min(SCALE_MAX, Math.max(SCALE_MIN, span / SCALE_REF_SPAN));
}

/** Tiến độ mũi tên 0..1 ở khung `frame` (mượt, không giật). */
export function arrowProgress(frame: number, totalFrames: number): number {
  return smooth(clamp01((frame - ARROW_START * totalFrames) / ((ARROW_END - ARROW_START) * totalFrames)));
}

/** Khung (số thực) mũi tên chạm điểm có tỉ lệ độ dài `at` — để địa danh/vụ nổ hiện đúng lúc. Ngược của `arrowProgress`. */
export function frameWhenArrowReaches(at: number, totalFrames: number): number {
  const target = clamp01(at);
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (smooth(mid) < target) lo = mid;
    else hi = mid;
  }
  return (ARROW_START + ((ARROW_END - ARROW_START) * (lo + hi)) / 2) * totalFrames;
}

/** Vị trí + điểm nhìn của máy quay ở khung `frame`. */
export function cameraPose(rig: CameraRig, frame: number): CameraPose {
  const { totalFrames, center, span } = rig;
  if (rig.mode === "hold") return { position: offset(center, WIDE_OFFSET, holdScale(span)), target: center };
  if (rig.mode === "push") {
    const k = smooth(clamp01(frame / Math.max(1, totalFrames - 1)));
    return { position: offset(center, WIDE_OFFSET, holdScale(span) * lerp(PUSH_FROM, PUSH_TO, k)), target: center };
  }
  const scale = sceneScale(span);
  const wideTarget = rig.headAt(WIDE_HEAD_AT);
  const wide = offset(wideTarget, WIDE_OFFSET, scale);
  const head = rig.headAt(arrowProgress(frame, totalFrames));
  const follow = offset(head, FOLLOW_OFFSET, scale);
  const blend = smooth(clamp01((frame - FOLLOW_BLEND_START * totalFrames) / ((FOLLOW_BLEND_END - FOLLOW_BLEND_START) * totalFrames)));
  return { position: mix(wide, follow, blend), target: mix(wideTarget, offset(head, FOLLOW_LOOK_AHEAD, scale), blend) };
}

/** Hold/push: lùi đủ xa để cả tuyến nằm trong khung. */
function holdScale(span: number): number {
  return Math.max(HOLD_MIN_SCALE, (span * HOLD_FRAMING) / HOLD_VIEW_WIDTH);
}
