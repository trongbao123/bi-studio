import type { Scene } from "three";
import type { FlightPath, Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import type { RenderQuality } from "@/lib/scene3d/xianxia/quality";
import type { RealmId } from "@/lib/scene3d/xianxia/realm";

/** Một trạm camera trong cõi: vị trí, điểm nhìn và góc mở dọc (độ). */
export type CameraStation = { position: Vec3; target: Vec3; fov: number };

/**
 * Hợp đồng chung của mọi cõi: cảnh đã dựng sẵn, bảng trạm camera, đường bay cho rồng/phượng và vòng đời.
 *
 * @remarks `stationFor` luôn trả bản sao. `update` chỉ phụ thuộc `tSec` tuyệt đối nên cùng seed, cùng t cho cùng khung.
 */
export type Realm = {
  readonly id: RealmId;
  readonly scene: Scene;
  stationFor(requested: RealmId): CameraStation;
  readonly actorPaths: { dragon: FlightPath; phoenix: FlightPath };
  update(tSec: number): void;
  setQuality(q: RenderQuality): void;
  dispose(): void;
};

export type RealmFactory = (id: RealmId, seed: number) => Realm;
