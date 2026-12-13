import type { CameraStation } from "@/lib/scene3d/xianxia/realms/realm-contract";
import type { RealmId } from "@/lib/scene3d/xianxia/realm";
import type { FlightPath, Vec3 } from "@/lib/scene3d/xianxia/flight-path";

/** Chân tháp (tâm đảo), mặt hồ ở y = 0. */
export const PAGODA_ORIGIN: Vec3 = [-22, 0, -62];
export const WATER_LEVEL = 0;
/** Hướng (đơn vị) từ người xem tới trăng và khoảng cách vẽ trăng; trăng đi theo camera nên không có thị sai. */
export const MOON_DIRECTION: Vec3 = [0.04, 0.27, -0.96];
export const MOON_DISTANCE = 400;
export const MOON_RADIUS = 30;

/** Trạm camera của cõi Tiên cảnh theo Ruling 6: mỗi `RealmId` một góc nhìn, đổi route trong cùng cõi thì bay giữa các trạm. */
export const TIEN_CANH_STATIONS: Readonly<Record<RealmId, CameraStation>> = {
  "tien-canh": { position: [18, 5, 32], target: [-4, 22, -62], fov: 40 },
  "day-bien": { position: [8, 1.8, 20], target: [-18, 14, -62], fov: 42 },
  "thu-cac": { position: [-4, 60, -14], target: [-22, 34, -62], fov: 50 },
  "bien-may": { position: [-10, 44, -30], target: [30, 64, -300], fov: 46 },
  "tran-phap": { position: [0, 4, 18], target: [-4, 90, -130], fov: 56 },
  "dung-nham": { position: [-75, 28, 40], target: [-22, 16, -62], fov: 44 },
};

/** Rồng bay vòng rộng ở giữa hồ, phượng vòng nhỏ bên trên và ngược chiều; cả hai nằm trước tháp, không cắt tháp. */
export const TIEN_CANH_DRAGON_PATH: FlightPath = { center: [6, 17, -18], radius: [32, 8, 11], speed: 6, seed: 7 };
export const TIEN_CANH_PHOENIX_PATH: FlightPath = { center: [-10, 28, -24], radius: [18, 4, 8], speed: -7.5, seed: 11 };

/** Đường bay của rồng và phượng cho một trạm. */
export type ActorPathPair = { dragon: FlightPath; phoenix: FlightPath };

const WEB_DRAGON_RADIUS: Vec3 = [45, 1.5, 4];
const WEB_PHOENIX_RADIUS: Vec3 = [24, 1.5, 3];

function webPaths(dragonCenter: Vec3, phoenixCenter: Vec3): ActorPathPair {
  return {
    dragon: { center: dragonCenter, radius: WEB_DRAGON_RADIUS, speed: TIEN_CANH_DRAGON_PATH.speed, seed: TIEN_CANH_DRAGON_PATH.seed },
    phoenix: { center: phoenixCenter, radius: WEB_PHOENIX_RADIUS, speed: TIEN_CANH_PHOENIX_PATH.speed, seed: TIEN_CANH_PHOENIX_PATH.seed },
  };
}

/**
 * Đường bay cho nền trang web, mỗi trạm một cặp: lướt ngang dải trống phía trên cột nội dung (dưới thanh trên, trên các thẻ)
 * ở 1920×1080, nên rồng và phượng không bay sau thẻ. Số liệu dò theo camera của từng trạm; test chiếu lên màn hình để giữ.
 */
export const TIEN_CANH_WEB_ACTOR_PATHS: Readonly<Record<RealmId, ActorPathPair>> = {
  "tien-canh": webPaths([-14, 70, -105], [3, 36, -32]),
  "day-bien": webPaths([-35, 66, -116], [-9, 28, -34]),
  "thu-cac": webPaths([-30, 52, -84], [-30, 50, -83]),
  "bien-may": webPaths([3, 80, -117], [-3, 63, -78]),
  "tran-phap": webPaths([-1, 62, -29], [-1, 47, -15]),
  "dung-nham": webPaths([-13, 56, -79], [-47, 40, -15]),
};

const PORTRAIT_DRAGON_RADIUS_YZ = [1.5, 4] as const;
const PORTRAIT_PHOENIX_RADIUS_YZ = [1.5, 3] as const;

type PortraitActorFlight = { center: Vec3; radiusX: number };

function portraitPaths(dragon: PortraitActorFlight, phoenix: PortraitActorFlight): ActorPathPair {
  return {
    dragon: { center: dragon.center, radius: [dragon.radiusX, ...PORTRAIT_DRAGON_RADIUS_YZ], speed: TIEN_CANH_DRAGON_PATH.speed, seed: TIEN_CANH_DRAGON_PATH.seed },
    phoenix: { center: phoenix.center, radius: [phoenix.radiusX, ...PORTRAIT_PHOENIX_RADIUS_YZ], speed: TIEN_CANH_PHOENIX_PATH.speed, seed: TIEN_CANH_PHOENIX_PATH.seed },
  };
}

/**
 * Đường bay cho nền trang web trên màn dọc (390×844): rồng và phượng lướt ngang dải phía trên bên phải, trong khoảng từ mép phải
 * của tiêu đề "Hôm nay" trở sang và trên thẻ đầu tiên, nên không bay sau chữ. Số liệu dò theo camera từng trạm ở khung dọc; test chiếu lên màn hình để giữ.
 */
export const TIEN_CANH_WEB_PORTRAIT_ACTOR_PATHS: Readonly<Record<RealmId, ActorPathPair>> = {
  "tien-canh": portraitPaths({ center: [-3, 79, -106], radiusX: 13 }, { center: [8, 37, -33], radiusX: 5 }),
  "day-bien": portraitPaths({ center: [-23, 74, -118], radiusX: 14 }, { center: [-5, 28, -35], radiusX: 5 }),
  "thu-cac": portraitPaths({ center: [-24, 55, -88], radiusX: 8 }, { center: [-24, 51, -86], radiusX: 7 }),
  "bien-may": portraitPaths({ center: [11, 85, -115], radiusX: 9 }, { center: [1, 64, -77], radiusX: 4 }),
  "tran-phap": portraitPaths({ center: [7, 68, -26], radiusX: 9 }, { center: [5, 47, -15], radiusX: 6 }),
  "dung-nham": portraitPaths({ center: [-3, 79, -106], radiusX: 13 }, { center: [8, 37, -33], radiusX: 5 }),
};

/** Chỗ mọc một cây đào trên đảo chính: (x, z) so với tâm đảo, chiều cao thân và bán kính tán. */
export type BlossomSpot = { x: number; z: number; height: number; crown: number };

/** Hai cây chính đứng hai bên bậc thềm trước tháp, hai cây phụ lùi về hai bên để lấp khoảng trống mà không che tháp. */
export const BLOSSOM_SPOTS: readonly BlossomSpot[] = [
  { x: -13.5, z: 9, height: 6.4, crown: 4.8 },
  { x: 14, z: 8, height: 5.6, crown: 4.2 },
  { x: -17.5, z: -3, height: 4.8, crown: 3.4 },
  { x: 16.5, z: -2.5, height: 4.4, crown: 3.1 },
];

/** Sương mù mũ: `fogFactor(d) = 1 - exp(-(d·density)²)` khớp `FogExp2` của three để chỉnh trên một chỗ. */
export const FOG_SETTINGS = { color: "#15335e", density: 0.0027 } as const;

/** Phần sương che vật ở khoảng cách `distance` (0 = rõ hoàn toàn, 1 = tan vào màu sương). */
export function fogFactor(distance: number, density: number = FOG_SETTINGS.density): number {
  const reach = distance * density;
  return 1 - Math.exp(-reach * reach);
}

/** Một lớp núi xa; lớp xa hơn sáng và nhạt hơn để tạo chiều sâu khí quyển. */
export type MountainSpec = { radius: number; baseY: number; peakHeight: number; haze: string; peak: string; rim: string; seed: number };

/** Năm lớp núi từ gần đến xa quanh cảnh; haze/đỉnh sáng dần về màu trời chân trời. */
export const MOUNTAIN_RINGS: readonly MountainSpec[] = [
  { radius: 255, baseY: -2, peakHeight: 36, haze: "#2a4570", peak: "#050c20", rim: "#1c3a5e", seed: 41 },
  { radius: 285, baseY: -2, peakHeight: 48, haze: "#34527c", peak: "#091430", rim: "#224468", seed: 31 },
  { radius: 315, baseY: -2, peakHeight: 62, haze: "#41608a", peak: "#0f1d40", rim: "#2c5072", seed: 23 },
  { radius: 345, baseY: -2, peakHeight: 78, haze: "#52729a", peak: "#182a52", rim: "#38607f", seed: 17 },
  { radius: 375, baseY: -2, peakHeight: 92, haze: "#6888ac", peak: "#233860", rim: "#46708c", seed: 13 },
];
