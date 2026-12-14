import type { FlightPath, Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import { GRADE } from "@/lib/scene3d/xianxia/grade";
import type { CameraStation } from "@/lib/scene3d/xianxia/realms/realm-contract";
import { freezeLook, type RealmLook, type Rgb } from "@/lib/scene3d/xianxia/realms/realm-look";
import type { ActorPathPair } from "@/lib/scene3d/xianxia/realms/tien-canh-layout";

function unit([x, y, z]: Vec3): Vec3 {
  const length = Math.hypot(x, y, z);

  return [x / length, y / length, z / length];
}

/** Tâm trận pháp: giữa mặt bệ đá, nơi đặt cột sáng trục; mọi vòng phù văn đồng tâm quanh điểm này. */
export const TRAN_PHAP_CENTER: Vec3 = [4, 0, -100];

/** Bảng màu tinh vân (không gian tuyến tính): chàm đen sâu, dải tinh vân lam ngọc và hổ phách phủ cả vòm, quầng vàng quanh tâm trận, không có sắc tím. */
export const TRAN_PHAP_SKY_PALETTE = {
  zenith: [0.002, 0.006, 0.03],
  mid: [0.004, 0.016, 0.06],
  horizon: [0.008, 0.03, 0.08],
  nebulaA: [0.012, 0.09, 0.15],
  nebulaB: [0.16, 0.09, 0.012],
  glow: [0.25, 0.16, 0.04],
  below: [0.003, 0.01, 0.035],
} as const satisfies Record<string, Rgb>;

/** Nền sao: số sao, bán kính vòm và độ cao tối thiểu (âm: có cả sao dưới chân trời vì bệ đá lơ lửng giữa không gian). */
export const TRAN_PHAP_STARS = { count: 4200, radius: 400, minElevation: -1 } as const;

/** Bệ đá tròn lơ lửng: bán kính mặt bệ, độ dày hai bậc và độ sâu khối đá phía dưới. */
export const TRAN_PHAP_PLATFORM = { radius: 50, tierRadius: 56, tierHeight: 3, slabHeight: 3, rockDepth: 32, rockTipRadius: 16, color: "#1b2c4a" } as const;

const LIGHT_RAW: Vec3 = [0.35, 0.8, 0.45];
/** Hướng (đơn vị) tới đèn chiếu cảnh vật: ánh lam lạnh từ phía trên lệch phải, tạo mặt sáng cho bệ đá và nhân vật. */
export const TRAN_PHAP_LIGHT_DIRECTION: Vec3 = unit(LIGHT_RAW);

/** Hướng (đơn vị) từ nhân vật lên đèn chính của cõi: quầng sáng của trận pháp ở xa phía trước, hơi cao. */
const KEY_LIGHT_RAW: Vec3 = [0.05, 0.55, -0.83];

/** Trạm duy nhất: nhìn chéo xuống từ trên cao, trận pháp nằm nửa dưới khung, cột sáng trục vươn ra khỏi mép trên. */
export const TRAN_PHAP_STATION: CameraStation = { position: [0, 52, -8], target: [3, 19, -100], fov: 54 };

/** Rồng bay vòng rộng quanh trận, phượng vòng nhỏ cao hơn và ngược chiều. */
export const TRAN_PHAP_DRAGON_PATH: FlightPath = { center: [4, 26, -100], radius: [46, 12, 30], speed: 6, seed: 7 };
export const TRAN_PHAP_PHOENIX_PATH: FlightPath = { center: [4, 40, -100], radius: [26, 8, 18], speed: -7.5, seed: 11 };

/** Đường bay cho nền trang web ngang: dải trống phía trên cột nội dung, sau trận pháp. Số liệu dò theo camera trạm; test chiếu lên màn hình để giữ. */
export const TRAN_PHAP_WEB_ACTOR_PATHS: ActorPathPair = {
  dragon: { center: [20, 55, -200], radius: [40, 1.5, 4], speed: TRAN_PHAP_DRAGON_PATH.speed, seed: TRAN_PHAP_DRAGON_PATH.seed },
  phoenix: { center: [24, 57, -198], radius: [22, 1.5, 3], speed: TRAN_PHAP_PHOENIX_PATH.speed, seed: TRAN_PHAP_PHOENIX_PATH.seed },
};

/** Đường bay cho nền trang web màn dọc (390×844): lệch sang phải, tránh tiêu đề và thẻ đầu. */
export const TRAN_PHAP_WEB_PORTRAIT_ACTOR_PATHS: ActorPathPair = {
  dragon: { center: [28, 55, -200], radius: [8, 1.5, 4], speed: TRAN_PHAP_DRAGON_PATH.speed, seed: TRAN_PHAP_DRAGON_PATH.seed },
  phoenix: { center: [30, 57, -198], radius: [6, 1.5, 3], speed: TRAN_PHAP_PHOENIX_PATH.speed, seed: TRAN_PHAP_PHOENIX_PATH.seed },
};

/**
 * Diện mạo Trận pháp: mây chuyển cảnh xanh chàm với mép vàng (không tím; độ lệch màu tới Tiên cảnh ≤ 0,45 để đổi look trơn ở 60 Hz),
 * đèn chính là quầng sáng trận pháp, tối ở vùng tối ngả chàm, bloom mạnh hơn mặc định để vàng–lam toả sáng, cả rồng và phượng.
 */
export const TRAN_PHAP_LOOK: RealmLook = freezeLook({
  veil: [0.2, 0.34, 0.5],
  veilRim: [0.95, 0.8, 0.45],
  keyLight: [...unit(KEY_LIGHT_RAW)],
  exposure: 1,
  grade: { shadowTint: [0.01, 0.01, 0.03], highlightTint: [1.06, 1.02, 0.9], contrast: GRADE.contrast, saturation: GRADE.saturation, vignette: GRADE.vignette },
  bloomStrength: 0.5,
  haze: 0,
  cast: { dragon: true, phoenix: true },
});
