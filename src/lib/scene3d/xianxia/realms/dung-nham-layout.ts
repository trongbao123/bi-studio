import type { FlightPath, Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import { freezeLook, type RealmLook } from "@/lib/scene3d/xianxia/realms/realm-look";
import { GRADE } from "@/lib/scene3d/xianxia/grade";
import type { CameraStation } from "@/lib/scene3d/xianxia/realms/realm-contract";
import type { ActorPathPair } from "@/lib/scene3d/xianxia/realms/tien-canh-layout";

function unit([x, y, z]: Vec3): Vec3 {
  const length = Math.hypot(x, y, z);

  return [x / length, y / length, z / length];
}

/** Cạnh mặt dung nham (đơn vị thế giới): đủ rộng để mép không lọt vào khung từ trạm. */
export const DUNG_NHAM_LAVA_SIZE = 900;

/** Vùng đặt cột bazan trên mặt dung nham: x, z cục bộ, bán kính chân và chiều cao cột. */
export const DUNG_NHAM_BASALT = { count: 72, x: { min: -85, max: 85 }, z: { min: -80, max: 4 }, radius: { min: 1.6, max: 4.2 }, height: { min: 3, max: 12 } } as const;

const KEY_LIGHT_RAW: Vec3 = [0.12, -0.8, -0.58];

/** Trạm duy nhất: nhìn chúc xuống mặt dung nham (≈ 37°), mạng nứt phủ gần kín khung. */
export const DUNG_NHAM_STATION: CameraStation = { position: [0, 36, 14], target: [0, 0, -34], fov: 52 };

/** Rồng lao về phía camera theo vòng dọc dài, phượng vòng cao hơn phía sau và ngược chiều. */
export const DUNG_NHAM_DRAGON_PATH: FlightPath = { center: [0, 17, -26], radius: [20, 3, 14], speed: 9, seed: 13 };
export const DUNG_NHAM_PHOENIX_PATH: FlightPath = { center: [0, 14, -52], radius: [28, 3, 8], speed: -8, seed: 17 };

/** Đường bay cho nền trang web ngang: dải trống phía trên cột nội dung, phía trên các cột bazan xa. Số liệu dò theo camera trạm; test chiếu lên màn hình để giữ. */
export const DUNG_NHAM_WEB_ACTOR_PATHS: ActorPathPair = {
  dragon: { center: [0, 19, -55], radius: [28, 1.5, 4], speed: DUNG_NHAM_DRAGON_PATH.speed, seed: DUNG_NHAM_DRAGON_PATH.seed },
  phoenix: { center: [0, 19, -50], radius: [18, 1.5, 3], speed: DUNG_NHAM_PHOENIX_PATH.speed, seed: DUNG_NHAM_PHOENIX_PATH.seed },
};

/** Đường bay cho nền trang web màn dọc (390×844): lệch sang phải, tránh tiêu đề và thẻ đầu. */
export const DUNG_NHAM_WEB_PORTRAIT_ACTOR_PATHS: ActorPathPair = {
  dragon: { center: [22, 20, -48], radius: [6, 1.5, 4], speed: DUNG_NHAM_DRAGON_PATH.speed, seed: DUNG_NHAM_DRAGON_PATH.seed },
  phoenix: { center: [24, 22, -50], radius: [5, 1.5, 3], speed: DUNG_NHAM_PHOENIX_PATH.speed, seed: DUNG_NHAM_PHOENIX_PATH.seed },
};

/**
 * Diện mạo Dung nham: mây chuyển cảnh đỏ sẫm mép cam, đèn chính từ dưới mặt dung nham lên, vùng sáng ngả vàng ấm, màu bão hoà hơn mặc định,
 * bloom vừa để khe nứt toả sáng, sóng nhiệt nhẹ, cả rồng và phượng.
 */
export const DUNG_NHAM_LOOK: RealmLook = freezeLook({
  veil: [0.45, 0.17, 0.12],
  veilRim: [1, 0.55, 0.2],
  keyLight: [...unit(KEY_LIGHT_RAW)],
  exposure: 0.95,
  grade: { shadowTint: [0.03, 0.005, 0], highlightTint: [1.1, 0.95, 0.85], contrast: GRADE.contrast, saturation: 1.2, vignette: GRADE.vignette },
  bloomStrength: 0.5,
  haze: 0.0025,
  cast: { dragon: true, phoenix: true },
});
