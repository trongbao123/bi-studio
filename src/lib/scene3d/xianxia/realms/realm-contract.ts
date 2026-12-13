import type { Scene } from "three";
import type { FlightPath, Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import type { RenderQuality } from "@/lib/scene3d/xianxia/quality";
import type { RealmId } from "@/lib/scene3d/xianxia/realm";
import type { RealmLook } from "@/lib/scene3d/xianxia/realms/realm-look";

/** Một trạm camera trong cõi: vị trí, điểm nhìn và góc mở dọc (độ). */
export type CameraStation = { position: Vec3; target: Vec3; fov: number };

/** Bố cục đường bay của nhân vật: `film` cho khung phim/poster (điện ảnh), `web` cho nền trang ngang (tránh cột nội dung), `web-portrait` cho nền trang trên màn dọc (tránh cả tiêu đề trang). */
export type ActorLayout = "film" | "web" | "web-portrait";

/**
 * Hợp đồng chung của mọi cõi: cảnh đã dựng sẵn, bảng trạm camera, đường bay cho rồng/phượng và vòng đời.
 *
 * @remarks `stationFor` luôn trả bản sao; `actorPathsFor` trả đường bay riêng cho từng trạm và bố cục. `update` chỉ phụ thuộc `tSec` tuyệt đối nên cùng seed, cùng t cho cùng khung.
 */
export type Realm = {
  readonly id: RealmId;
  readonly scene: Scene;
  readonly look: RealmLook;
  stationFor(requested: RealmId): CameraStation;
  actorPathsFor(requested: RealmId, layout: ActorLayout): { dragon: FlightPath; phoenix: FlightPath };
  update(tSec: number): void;
  setQuality(q: RenderQuality): void;
  dispose(): void;
};

export type RealmFactory = (id: RealmId, seed: number) => Realm;
