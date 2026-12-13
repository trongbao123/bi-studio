import type { Object3D } from "three";
import type { FlightPath, Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import type { RenderQuality } from "@/lib/scene3d/xianxia/quality";

/** Nhân vật dựng thủ tục: thời gian là tham số tuyệt đối nên khung t luôn dựng được lại y hệt. */
export type XianxiaActor = {
  readonly object: Object3D;
  update(tSec: number): void;
  setPath(path: FlightPath, blendSec: number): void;
  setQuality(quality: RenderQuality): void;
  headPosition(): Vec3;
  /** Giải phóng geometry và material; gọi một lần. */
  dispose(): void;
};
