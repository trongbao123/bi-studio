import type { FlightPath, Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import { GRADE } from "@/lib/scene3d/xianxia/grade";
import type { Box } from "@/lib/scene3d/xianxia/realms/particles";
import type { CameraStation } from "@/lib/scene3d/xianxia/realms/realm-contract";
import { freezeLook, type RealmLook } from "@/lib/scene3d/xianxia/realms/realm-look";
import type { ActorPathPair } from "@/lib/scene3d/xianxia/realms/tien-canh-layout";
import { waterfallAnchor, type IslandSpec, type MistSpec } from "@/lib/scene3d/xianxia/realms/tien-canh-vista";
import type { SkyPalette } from "@/lib/scene3d/xianxia/shaders/sky-palette";

/** Cao độ lớp biển mây thấp nhất; chân mọi thác chạm tới đây. */
export const CLOUD_SEA_Y = -40;

function unit([x, y, z]: Vec3): Vec3 {
  const length = Math.hypot(x, y, z);
  return [x / length, y / length, z / length];
}

/** Hướng (đơn vị) tới trăng: bên trái, cao, ngả về phía trước trạm. */
export const THU_CAC_MOON_DIRECTION: Vec3 = unit([-0.38, 0.3, -0.87]);

/** Trời đêm chàm–xanh lam sâu: đỉnh gần đen, chân trời xanh ngọc đậm hơn Tiên cảnh (không gian tuyến tính). */
export const THU_CAC_SKY_PALETTE: SkyPalette = {
  zenith: [0.002, 0.006, 0.04],
  mid: [0.004, 0.025, 0.13],
  low: [0.01, 0.07, 0.22],
  horizon: [0.03, 0.16, 0.3],
};

/** Sương mù tím chàm; khớp `FogExp2` của three. */
export const THU_CAC_FOG = { color: "#17325f", density: 0.0024 } as const;

const PAVILION_AT_X = 46;
const PAVILION_AT_Z = -92;

/** Chân điện thư các trên đảo chính (tâm mặt đảo, nhấc lên cao đỉnh đảo). */
export const THU_CAC_PAVILION_AT: Vec3 = [PAVILION_AT_X, 4.6, PAVILION_AT_Z];

/** Thông số biển mây: ba lớp cách nhau 6 đơn vị, thân tím lam sáng dần lên mặt trên. */
export const THU_CAC_CLOUD_SEA = {
  size: 3000,
  layers: 3,
  layerGap: 6,
  top: [0.16, 0.24, 0.38],
  bottom: [0.02, 0.04, 0.1],
} as const;

const TOP_CLOUD_Y = CLOUD_SEA_Y + (THU_CAC_CLOUD_SEA.layers - 1) * THU_CAC_CLOUD_SEA.layerGap;
const THU_CAC_MIST: MistSpec = { y: TOP_CLOUD_Y + 1.5, size: 0.26, strength: 0.4 };
const SPRAY_REACH = 9;
const SPRAY_HEIGHT = 10;

/** Dấu chân điện thư các trên đảo chính (đế vuông, bậc thềm phía trước, mái hiên), đã chừa lề: cây và cỏ không mọc trong đó. */
const PAVILION_KEEP_OUT = { side: 20.6, back: 20.6, front: 26.4 } as const;
/**
 * Các đảo bay: đảo chính mang điện thư các ở bên phải, đảo thác ở giữa và bên trái, đảo xa trên cao.
 * Đảo lơ lửng (không trụ đá); thác cố định phía `facing` để ba thác rơi vào dải trước thư các.
 */
export const THU_CAC_ISLANDS: readonly IslandSpec[] = [
  { at: [PAVILION_AT_X, 4, PAVILION_AT_Z], radius: 34, pagodaScale: 0, waterfall: true, pillar: false, facing: 2.5, mist: THU_CAC_MIST, keepOut: { min: [PAVILION_AT_X - PAVILION_KEEP_OUT.side, PAVILION_AT_Z - PAVILION_KEEP_OUT.back], max: [PAVILION_AT_X + PAVILION_KEEP_OUT.side, PAVILION_AT_Z + PAVILION_KEEP_OUT.front] } },
  { at: [-45, 14, -120], radius: 20, pagodaScale: 0.55, waterfall: true, pillar: false, facing: 0.5, mist: THU_CAC_MIST },
  { at: [-110, 30, -190], radius: 22, pagodaScale: 0.6, waterfall: true, pillar: false, facing: 1.2, mist: THU_CAC_MIST },
  { at: [95, 38, -170], radius: 18, pagodaScale: 0.45, waterfall: false, pillar: false },
  { at: [-5, 56, -230], radius: 26, pagodaScale: 0.7, waterfall: true, pillar: false, facing: 1.6, mist: THU_CAC_MIST },
  { at: [-100, 2, -96], radius: 13, pagodaScale: 0, waterfall: false, pillar: false },
  { at: [136, 10, -124], radius: 12, pagodaScale: 0.3, waterfall: false, pillar: false },
];

/** Một cầu treo: hai đầu mút trên mặt hai đảo và độ võng ở giữa. */
export type Bridge = { from: Vec3; to: Vec3; sag: number };

const BRIDGE_INSET = 0.8;
const BRIDGE_DECK_LIFT = 0.5;
const BRIDGE_SAG = 4;

function bridgeEnd(spec: IslandSpec, toward: IslandSpec): Vec3 {
  const dx = toward.at[0] - spec.at[0];
  const dz = toward.at[2] - spec.at[2];
  const length = Math.hypot(dx, dz);
  return [spec.at[0] + (dx / length) * spec.radius * BRIDGE_INSET, spec.at[1] + BRIDGE_DECK_LIFT, spec.at[2] + (dz / length) * spec.radius * BRIDGE_INSET];
}

function bridgeBetween(fromIndex: number, toIndex: number): Bridge {
  const from = THU_CAC_ISLANDS[fromIndex];
  const to = THU_CAC_ISLANDS[toIndex];
  return { from: bridgeEnd(from, to), to: bridgeEnd(to, from), sag: BRIDGE_SAG };
}

/** Hộp bụi nước quanh chân từng thác (cùng thứ tự các đảo có thác): sát mặt lớp mây trên cùng. */
export const SPRAY_BOXES: readonly Box[] = THU_CAC_ISLANDS.filter((spec) => spec.waterfall).map((spec) => {
  const [x, z] = waterfallAnchor({ ...spec, facing: spec.facing ?? 0 });
  return { min: [x - SPRAY_REACH, TOP_CLOUD_Y, z - SPRAY_REACH], max: [x + SPRAY_REACH, TOP_CLOUD_Y + SPRAY_HEIGHT, z + SPRAY_REACH] };
});

export const THU_CAC_BRIDGES: readonly Bridge[] = [bridgeBetween(0, 1), bridgeBetween(1, 5), bridgeBetween(0, 6)];

/** Trạm duy nhất: ngang tầm đảo, nhìn vào điện thư các lệch phải, biển mây trải bên dưới, trăng ở góc trái. */
export const THU_CAC_STATION: CameraStation = { position: [-8, 14, 0], target: [10, 12, -92], fov: 50 };

/** Rồng bay vòng rộng giữa các đảo trước điện, phượng vòng nhỏ cao hơn và ngược chiều. */
export const THU_CAC_DRAGON_PATH: FlightPath = { center: [6, 24, -52], radius: [34, 7, 12], speed: 6, seed: 7 };
export const THU_CAC_PHOENIX_PATH: FlightPath = { center: [16, 36, -70], radius: [20, 4, 9], speed: -7.5, seed: 11 };

/** Đường bay cho nền trang web ngang: lướt dải trống phía trên cột nội dung, trên vật cản. Số liệu dò theo camera trạm; test chiếu lên màn hình để giữ. */
export const THU_CAC_WEB_ACTOR_PATHS: ActorPathPair = {
  dragon: { center: [21, 55, -120], radius: [40, 1.5, 4], speed: THU_CAC_DRAGON_PATH.speed, seed: THU_CAC_DRAGON_PATH.seed },
  phoenix: { center: [26, 56, -118], radius: [22, 1.5, 3], speed: THU_CAC_PHOENIX_PATH.speed, seed: THU_CAC_PHOENIX_PATH.seed },
};

/** Đường bay cho nền trang web màn dọc (390×844): lệch sang phải, tránh tiêu đề và thẻ đầu. */
export const THU_CAC_WEB_PORTRAIT_ACTOR_PATHS: ActorPathPair = {
  dragon: { center: [28, 54, -118], radius: [8, 1.5, 4], speed: THU_CAC_DRAGON_PATH.speed, seed: THU_CAC_DRAGON_PATH.seed },
  phoenix: { center: [30, 56, -116], radius: [6, 1.5, 3], speed: THU_CAC_PHOENIX_PATH.speed, seed: THU_CAC_PHOENIX_PATH.seed },
};

/** Diện mạo Thư các: mây chuyển cảnh xám xanh sáng (độ lệch màu tới Tiên cảnh ≤ 0,45 để đổi look trơn ở 60 Hz), đèn chính là trăng, chỉnh màu mặc định của Tiên cảnh (đêm chàm tím), cả rồng và phượng. */
export const THU_CAC_LOOK: RealmLook = freezeLook({
  veil: [0.34, 0.46, 0.58],
  veilRim: [0.7, 0.85, 0.9],
  keyLight: [...THU_CAC_MOON_DIRECTION],
  exposure: 1,
  grade: { shadowTint: GRADE.shadowTint, highlightTint: GRADE.highlightTint, contrast: GRADE.contrast, saturation: GRADE.saturation, vignette: GRADE.vignette },
  bloomStrength: 0.36,
  haze: 0,
  cast: { dragon: true, phoenix: true },
});

