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
