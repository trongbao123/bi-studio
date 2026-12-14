import type { Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import type { CameraStation } from "@/lib/scene3d/xianxia/realms/realm-contract";

/** Thời gian một chuyến bay giữa hai trạm (giây). */
export const TRANSITION_SEC = 1.2;

/** Độ nâng tối thiểu của camera ở giữa đường khi xuyên tầng mây. */
export const CLOUD_LIFT = 6;

const DRIFT_AMPLITUDE = 0.25;
const DRIFT_PERIOD_SEC = [11, 13, 17] as const;
const HALF = 0.5;

/** Kẹp vào [0, 1]; NaN coi như 0. */
const clamp01 = (value: number): number => Math.min(1, Math.max(0, value || 0));

/** Làm mượt vào-ra bậc ba: 0 → 0, 1 → 1, đạo hàm 0 ở hai đầu. */
function easeInOut(progress: number): number {
  return progress * progress * (3 - 2 * progress);
}

const blend = (start: number, end: number, ratio: number): number => start + (end - start) * ratio;

function createStation(): CameraStation {
  return { position: [0, 0, 0], target: [0, 0, 0], fov: 0 };
}

/**
 * Trạm camera tại tiến độ `u` của chuyến bay `from` → `to`; ở giữa đường nâng lên qua tầng mây.
 *
 * @param u tiến độ, kẹp vào [0, 1].
 * @param out nơi ghi kết quả; bỏ trống thì tạo mới. Vòng lặp mỗi khung nên truyền `out` dùng lại.
 * @remarks Độ nâng tính từ trạm cao hơn nên điểm giữa luôn cao hơn cả hai trạm; hai trạm gần nhau thì khoảng cách
 * tới `to` có thể tăng lúc đầu, đúng ý đồ.
 */
export function cameraFlight(from: CameraStation, to: CameraStation, u: number, out: CameraStation = createStation()): CameraStation {
  const eased = easeInOut(clamp01(u));
  const arc = Math.sin(Math.PI * eased);
  const heightGap = Math.abs(to.position[1] - from.position[1]);
  const lift = arc * (CLOUD_LIFT + heightGap * HALF);
  for (let axis = 0; axis < 3; axis += 1) {
    out.position[axis] = blend(from.position[axis], to.position[axis], eased);
    out.target[axis] = blend(from.target[axis], to.target[axis], eased);
  }
  out.position[1] += lift;
  out.fov = blend(from.fov, to.fov, eased);
  return out;
}

/** Khoảng lao vào khối mây (rồi lùi ra khỏi nó ở cõi đích) của chuyến bay khác cõi. */
export const CROSS_REALM_REACH = 12;

/** Tiến độ tuyệt đối u của chuyến bay khác cõi mà tại đó chặng, cảnh và đường nhân vật cùng đổi. */
export const COMMIT_PROGRESS = 0.5;

/** Cửa sổ u mà look nội suy; nằm trọn lúc camera ở trong lõi mây (u ∈ [start, end] quanh `COMMIT_PROGRESS`). */
export const LOOK_BLEND = { start: 0.42, end: 0.58 } as const;

const FALLBACK_FORWARD: Vec3 = [0, 0, -1];
const MIN_FORWARD_LENGTH = 1e-9;
const forwardScratch: Vec3 = [0, 0, 0];
const exitScratch = createStation();
const entryScratch = createStation();

/** Ghi hướng nhìn đơn vị của trạm vào `out` (điểm nhìn trùng vị trí thì nhìn về -z); không cấp phát. */
function writeForward(station: CameraStation, out: Vec3): Vec3 {
  const x = station.target[0] - station.position[0];
  const y = station.target[1] - station.position[1];
  const z = station.target[2] - station.position[2];
  const length = Math.hypot(x, y, z);
  if (length < MIN_FORWARD_LENGTH) {
    out[0] = FALLBACK_FORWARD[0];
    out[1] = FALLBACK_FORWARD[1];
    out[2] = FALLBACK_FORWARD[2];
    return out;
  }
  out[0] = x / length;
  out[1] = y / length;
  out[2] = z / length;
  return out;
}

/**
 * Trạm camera ở tâm khối mây phía cõi cũ: lao `CROSS_REALM_REACH` theo hướng nhìn của `from` và nâng `CLOUD_LIFT`; giữ điểm nhìn và fov.
 *
 * @param out nơi ghi kết quả; bỏ trống thì tạo mới.
 */
export function exitStation(from: CameraStation, out: CameraStation = createStation()): CameraStation {
  const forward = writeForward(from, forwardScratch);
  for (let axis = 0; axis < 3; axis += 1) {
    out.position[axis] = from.position[axis] + forward[axis] * CROSS_REALM_REACH;
    out.target[axis] = from.target[axis];
  }
  out.position[1] += CLOUD_LIFT;
  out.fov = from.fov;
  return out;
}

/**
 * Trạm camera ở tâm khối mây phía cõi mới: lùi `CROSS_REALM_REACH` khỏi trạm đích `to` (ngược hướng nhìn) và nâng `CLOUD_LIFT`; nhìn về điểm nhìn của `to`.
 *
 * @param out nơi ghi kết quả; bỏ trống thì tạo mới.
 */
export function entryStation(to: CameraStation, out: CameraStation = createStation()): CameraStation {
  const forward = writeForward(to, forwardScratch);
  for (let axis = 0; axis < 3; axis += 1) {
    out.position[axis] = to.position[axis] - forward[axis] * CROSS_REALM_REACH;
    out.target[axis] = to.target[axis];
  }
  out.position[1] += CLOUD_LIFT;
  out.fov = to.fov;
  return out;
}

/** Bay thẳng `from` → `to` theo `easeInOut`, không nâng giữa đường (trạm vào/ra khối mây đã mang sẵn độ nâng `CLOUD_LIFT`). */
function flyStraight(from: CameraStation, to: CameraStation, u: number, out: CameraStation): CameraStation {
  const eased = easeInOut(clamp01(u));
  for (let axis = 0; axis < 3; axis += 1) {
    out.position[axis] = blend(from.position[axis], to.position[axis], eased);
    out.target[axis] = blend(from.target[axis], to.target[axis], eased);
  }
  out.fov = blend(from.fov, to.fov, eased);
  return out;
}

/**
 * Camera của chuyến bay khác cõi hai chặng: u < `COMMIT_PROGRESS` bay `from` → `exitStation(from)` trong hệ cõi cũ,
 * ngược lại bay `entryStation(to)` → `to` trong hệ cõi mới (hai hệ có thể cách nhau rất xa); mỗi chặng bay thẳng, không nâng thêm giữa đường.
 *
 * @param u tiến độ, kẹp vào [0, 1].
 * @param out nơi ghi kết quả; bỏ trống thì tạo mới.
 * @remarks Tại u = `COMMIT_PROGRESS` camera nhảy từ tâm khối mây cõi cũ sang tâm khối mây cõi mới; lúc đó cả hai bị lõi mây che kín.
 */
export function crossRealmFlight(from: CameraStation, to: CameraStation, u: number, out: CameraStation = createStation()): CameraStation {
  const progress = clamp01(u);
  if (progress < COMMIT_PROGRESS) return flyStraight(from, exitStation(from, exitScratch), progress / COMMIT_PROGRESS, out);
  return flyStraight(entryStation(to, entryScratch), to, (progress - COMMIT_PROGRESS) / (1 - COMMIT_PROGRESS), out);
}

/** Trọng số nội suy look theo tiến độ chuyến bay: 0 trước `LOOK_BLEND.start`, 1 sau `LOOK_BLEND.end`, mượt ở giữa. */
export function lookBlend(u: number): number {
  return easeInOut(clamp01((clamp01(u) - LOOK_BLEND.start) / (LOOK_BLEND.end - LOOK_BLEND.start)));
}

/**
 * Trạm camera với độ trôi nhẹ quanh vị trí gốc (lệch tối đa ~0,43 đơn vị, chu kỳ chậm); `still` trả đúng trạm.
 *
 * @param out nơi ghi kết quả; bỏ trống thì tạo mới.
 */
export function cameraDrift(station: CameraStation, tSec: number, still: boolean, out: CameraStation = createStation()): CameraStation {
  for (let axis = 0; axis < 3; axis += 1) {
    const offset = still ? 0 : DRIFT_AMPLITUDE * Math.sin((2 * Math.PI * tSec) / DRIFT_PERIOD_SEC[axis]);
    out.position[axis] = station.position[axis] + offset;
    out.target[axis] = station.target[axis];
  }
  out.fov = station.fov;
  return out;
}
