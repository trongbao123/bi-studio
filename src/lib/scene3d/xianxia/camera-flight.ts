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

/** Độ mờ lớp mây phủ màn hình: 0 ở hai đầu chuyến bay, 1 ở giữa. */
export function cloudOpacity(u: number): number {
  return Math.sin(Math.PI * clamp01(u));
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
