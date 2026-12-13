import type { FlightPath, Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import { GRADE } from "@/lib/scene3d/xianxia/grade";
import type { PeakSpec } from "@/lib/scene3d/xianxia/realms/peak";
import type { Box } from "@/lib/scene3d/xianxia/realms/particles";
import type { CameraStation } from "@/lib/scene3d/xianxia/realms/realm-contract";
import { freezeLook, type RealmLook, type Rgb } from "@/lib/scene3d/xianxia/realms/realm-look";
import type { RayStyle } from "@/lib/scene3d/xianxia/realms/tien-canh-effects";
import type { ActorPathPair, MountainSpec } from "@/lib/scene3d/xianxia/realms/tien-canh-layout";

function unit([x, y, z]: Vec3): Vec3 {
  const length = Math.hypot(x, y, z);
  return [x / length, y / length, z / length];
}

const SUN_RAW: Vec3 = [-0.22, 0.1, -0.97];
/** Hướng (đơn vị) tới mặt trời: thấp sát chân trời, lệch trái trạm camera. */
export const BIEN_MAY_SUN_DIRECTION: Vec3 = unit(SUN_RAW);

const LIGHT_RAW: Vec3 = [-0.78, 0.38, 0.1];
/** Hướng (đơn vị) tới đèn chiếu cảnh vật: nắng sớm lệch hẳn sang trái để sườn núi hướng camera có mặt sáng ấm và mặt tối lạnh (mặt trời thật nằm sau đỉnh nên chỉ thấy ngược sáng). */
export const BIEN_MAY_LIGHT_DIRECTION: Vec3 = unit(LIGHT_RAW);

/** Bảng màu bình minh (không gian tuyến tính): xanh lam nhạt dần về kem đào ở chân trời, cam rực quanh mặt trời, không có sắc tím. */
export const BIEN_MAY_SKY_PALETTE = {
  zenith: [0.02, 0.09, 0.3],
  mid: [0.1, 0.32, 0.62],
  low: [0.6, 0.5, 0.34],
  horizon: [0.9, 0.42, 0.16],
  glow: [1, 0.45, 0.1],
  below: [0.4, 0.34, 0.34],
} as const satisfies Record<string, Rgb>;

/** Sương mù đào nhạt; khớp `FogExp2` của three. */
export const BIEN_MAY_FOG = { color: "#e8a07c", density: 0.0026 } as const;

/** Gốc đỉnh núi (tâm chân núi, ngang mặt dưới biển mây). */
export const BIEN_MAY_PEAK_AT: Vec3 = [52, 0, -122];

/** Hình đỉnh núi chính. */
export const BIEN_MAY_PEAK: PeakSpec = { seed: 21, height: 84, radius: 42, ridges: 5 };

/** Biển mây ba lớp, lớp thấp nhất sát chân núi; thân xanh xám, đỉnh mây kem đào, mép cam hướng mặt trời, xa dần hoà vào sương đào. */
export const BIEN_MAY_CLOUD_SEA = {
  y: 0,
  size: 3000,
  layers: 3,
  layerGap: 8,
  top: [0.8, 0.5, 0.3],
  bottom: [0.1, 0.22, 0.28],
  rim: [1, 0.66, 0.3],
  haze: [0.85, 0.45, 0.24],
  scale: 0.024,
  relief: 14,
} as const;

/** Tia nắng vàng hồng nở rộng. */
export const BIEN_MAY_RAY_STYLE: RayStyle = { color: [0.5, 0.3, 0.14], spread: 0.07 };

/** Ba lớp núi xa nhô khỏi biển mây, càng xa càng nhạt và ngả hồng; thung lũng mở về phía mặt trời. */
export const BIEN_MAY_RINGS: readonly MountainSpec[] = [
  { radius: 330, baseY: 0, peakHeight: 70, haze: "#f1a67f", peak: "#2a6670", rim: "#3a2410", seed: 41 },
  { radius: 390, baseY: 0, peakHeight: 92, haze: "#f6b996", peak: "#487f88", rim: "#3a2410", seed: 31 },
  { radius: 450, baseY: 0, peakHeight: 112, haze: "#f9c9a8", peak: "#78a2a8", rim: "#3a2410", seed: 23 },
];

/** Hộp bụi nắng: trước và quanh đỉnh, trên mặt biển mây. */
export const BIEN_MAY_DUST_BOX: Box = { min: [-70, 16, -170], max: [110, 76, 10] };

/** Bụi nắng thưa: số hạt và cỡ (nửa cạnh quad, đơn vị thế giới). */
export const BIEN_MAY_DUST = { count: 70, size: [0.22, 0.5], color: [0.9, 0.5, 0.2] } as const;

/** Trạm duy nhất: trên mặt biển mây, đỉnh núi lệch phải, mặt trời mọc thấp bên trái. */
export const BIEN_MAY_STATION: CameraStation = { position: [-6, 46, 30], target: [16, 64, -110], fov: 50 };

/** Rồng bay vòng rộng trước chân đỉnh, phượng vòng quanh đỉnh ngược chiều. */
export const BIEN_MAY_DRAGON_PATH: FlightPath = { center: [18, 50, -40], radius: [40, 7, 14], speed: 6, seed: 7 };
export const BIEN_MAY_PHOENIX_PATH: FlightPath = { center: [BIEN_MAY_PEAK_AT[0], 62, BIEN_MAY_PEAK_AT[2]], radius: [42, 5, 42], speed: -7.5, seed: 11 };

/** Đường bay cho nền trang web ngang: lướt dải trống trên cùng, phía trước đỉnh. Số liệu dò theo camera trạm; test chiếu lên màn hình để giữ. */
export const BIEN_MAY_WEB_ACTOR_PATHS: ActorPathPair = {
  dragon: { center: [20, 84, -46], radius: [38, 1.5, 4], speed: BIEN_MAY_DRAGON_PATH.speed, seed: BIEN_MAY_DRAGON_PATH.seed },
  phoenix: { center: [24, 86, -44], radius: [20, 1.5, 3], speed: BIEN_MAY_PHOENIX_PATH.speed, seed: BIEN_MAY_PHOENIX_PATH.seed },
};

/** Đường bay cho nền trang web màn dọc (390×844): lệch sang phải, tránh tiêu đề và thẻ đầu. */
export const BIEN_MAY_WEB_PORTRAIT_ACTOR_PATHS: ActorPathPair = {
  dragon: { center: [20, 84, -46], radius: [8, 1.5, 4], speed: BIEN_MAY_DRAGON_PATH.speed, seed: BIEN_MAY_DRAGON_PATH.seed },
  phoenix: { center: [28, 88, -44], radius: [6, 1.5, 3], speed: BIEN_MAY_PHOENIX_PATH.speed, seed: BIEN_MAY_PHOENIX_PATH.seed },
};

/**
 * Diện mạo Biển mây: mây chuyển cảnh xám hồng nhạt (độ lệch màu tới Tiên cảnh ≤ 0,45 để đổi look trơn ở 60 Hz), đèn chính là mặt trời,
 * chỉnh màu ấm hơn mặc định, phơi sáng gần các cõi khác, cả rồng và phượng.
 */
export const BIEN_MAY_LOOK: RealmLook = freezeLook({
  veil: [0.46, 0.4, 0.42],
  veilRim: [1, 0.8, 0.55],
  keyLight: [...BIEN_MAY_SUN_DIRECTION],
  exposure: 0.84,
  grade: { shadowTint: [0.01, 0.025, 0.04], highlightTint: [1.1, 1.0, 0.92], contrast: GRADE.contrast, saturation: GRADE.saturation, vignette: GRADE.vignette },
  bloomStrength: 0.3,
  haze: 0,
  cast: { dragon: true, phoenix: true },
});
