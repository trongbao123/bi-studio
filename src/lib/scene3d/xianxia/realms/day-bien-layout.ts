import type { FlightPath, Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import { rockTone } from "@/lib/scene3d/xianxia/realms/island-dressing";
import type { CameraStation } from "@/lib/scene3d/xianxia/realms/realm-contract";
import { freezeLook, type RealmLook } from "@/lib/scene3d/xianxia/realms/realm-look";
import type { ActorPathPair } from "@/lib/scene3d/xianxia/realms/tien-canh-layout";

/** Mặt nước (y) và mặt đáy biển trung bình (y). */
export const SURFACE_Y = 40;
export const SEABED_Y = 0;

/** Hệ số tắt sáng theo mỗi đơn vị sâu dưới mặt nước (đáy biển, rong, cá). */
export const LIGHT_FALLOFF = 0.028;

/** Vách vực chính bên phải trạm (x của mặt vách) và vách xa bên trái. */
export const RIGHT_CLIFF_X = 38;
export const LEFT_CLIFF_X = -80;

/** Trạm duy nhất của cõi: dưới nước, ngước nhẹ lên mặt nước, vách vực chiếm nửa phải khung, san hô ở 1/3 dưới. */
export const DAY_BIEN_STATION: CameraStation = { position: [0, 8, 34], target: [-3, 22, -40], fov: 44 };

function unit([x, y, z]: Vec3): Vec3 {
  const length = Math.hypot(x, y, z);
  return [x / length, y / length, z / length];
}

/** Hướng (đơn vị) tới nguồn sáng trên mặt nước: gần thẳng đứng, lệch nhẹ để tia sáng xiên. */
export const DAY_BIEN_LIGHT_DIRECTION: Vec3 = unit([0.22, 0.95, -0.2]);

/** Rồng bay vòng rộng giữa tầng nước, cách đáy và mặt nước đủ xa; phượng (ẩn ở cõi này) ngược chiều, vòng nhỏ hơn và cao hơn. */
export const DAY_BIEN_DRAGON_PATH: FlightPath = { center: [-4, 20, -20], radius: [24, 7, 10], speed: 6, seed: 7 };
export const DAY_BIEN_PHOENIX_PATH: FlightPath = { center: [6, 27, -26], radius: [14, 4, 7], speed: -7.5, seed: 11 };

/**
 * Đường bay cho nền trang web ngang: lướt dọc dải trống phía trên cột nội dung ở 1920×1080, trước vách vực.
 * Số liệu dò theo camera của trạm; test chiếu lên màn hình để giữ.
 */
export const DAY_BIEN_WEB_ACTOR_PATHS: ActorPathPair = {
  dragon: { center: [-6, 33, -12], radius: [14, 1.5, 4], speed: DAY_BIEN_DRAGON_PATH.speed, seed: DAY_BIEN_DRAGON_PATH.seed },
  phoenix: { center: [-8, 33, -14], radius: [6, 1.5, 3], speed: DAY_BIEN_PHOENIX_PATH.speed, seed: DAY_BIEN_PHOENIX_PATH.seed },
};

/** Đường bay cho nền trang web màn dọc (390×844): lệch sang phải, tránh tiêu đề và thẻ đầu. */
export const DAY_BIEN_WEB_PORTRAIT_ACTOR_PATHS: ActorPathPair = {
  dragon: { center: [2, 33, -12], radius: [5, 1.5, 4], speed: DAY_BIEN_DRAGON_PATH.speed, seed: DAY_BIEN_DRAGON_PATH.seed },
  phoenix: { center: [5, 33, -14], radius: [5, 1.5, 3], speed: DAY_BIEN_PHOENIX_PATH.speed, seed: DAY_BIEN_PHOENIX_PATH.seed },
};

/** Nước xanh ngọc đậm; sương nước khớp `FogExp2` của three. */
export const DAY_BIEN_FOG = { color: "#093a4e", density: 0.012 } as const;

/** Diện mạo khởi điểm của Đáy biển: mây chuyển cảnh xanh ngọc, đèn từ mặt nước, chỉnh màu lạnh có điểm sáng ấm, chỉ rồng xuất hiện. */
export const DAY_BIEN_LOOK: RealmLook = freezeLook({
  veil: [0.1, 0.36, 0.46],
  veilRim: [0.55, 0.85, 0.9],
  keyLight: [...DAY_BIEN_LIGHT_DIRECTION],
  exposure: 0.82,
  grade: { shadowTint: [0, 0.03, 0.05], highlightTint: [0.95, 1.05, 1.08], contrast: 1.1, saturation: 1.2, vignette: 0.4 },
  bloomStrength: 0.45,
  haze: 0,
  cast: { dragon: true, phoenix: false },
});

const BROAD_DUNE = { scale: 0.035, amplitude: 3.2 } as const;
const FINE_RIPPLE = { scale: 0.14, amplitude: 0.7, offsetY: 7 } as const;
const ROCK_TONE_MEAN = 0.9;
const CLIFF_FOOT = { rise: 9, reach: 16 } as const;

function smoothstep(from: number, to: number, value: number): number {
  const ratio = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return ratio * ratio * (3 - 2 * ratio);
}

/** Cao độ đáy biển tại (x, z): cồn cát rộng cộng gợn mịn, dốc lên sát chân hai vách vực. */
export function seabedHeight(x: number, z: number): number {
  const broad = rockTone(x * BROAD_DUNE.scale, 0, z * BROAD_DUNE.scale) - ROCK_TONE_MEAN;
  const fine = rockTone(x * FINE_RIPPLE.scale, FINE_RIPPLE.offsetY, z * FINE_RIPPLE.scale) - ROCK_TONE_MEAN;
  const rightFoot = smoothstep(RIGHT_CLIFF_X - CLIFF_FOOT.reach, RIGHT_CLIFF_X + 2, x);
  const leftFoot = smoothstep(LEFT_CLIFF_X + CLIFF_FOOT.reach, LEFT_CLIFF_X - 2, x);
  return SEABED_Y + BROAD_DUNE.amplitude * broad + FINE_RIPPLE.amplitude * fine + CLIFF_FOOT.rise * (rightFoot + leftFoot);
}
