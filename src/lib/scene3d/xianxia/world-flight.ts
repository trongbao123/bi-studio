import type { CameraStation, Realm } from "@/lib/scene3d/xianxia/realms/realm-contract";
import type { RealmChoice, RealmId } from "@/lib/scene3d/xianxia/realm";
import { TRANSITION_SEC } from "@/lib/scene3d/xianxia/camera-flight";
import type { RealmSwitch } from "@/lib/scene3d/xianxia/world";

/** Một lời gọi `setRealm` đã dựng xong cõi hoặc dùng lại cõi đang hiện. */
export type Request = {
  choice: RealmChoice;
  realmId: RealmId;
  realm: Realm;
  /** Cõi do request dựng thì request huỷ phải dispose; cõi đang hiện của world thì không. Request đổi trạm của cõi đang bay tới thừa hưởng quyền sở hữu của chuyến trước. */
  owned: boolean;
  station: CameraStation;
  settle(result: RealmSwitch): void;
};

export type Displayed = { realm: Realm; realmId: RealmId; stationKey: RealmId; still: boolean; station: CameraStation };

/** `cross`: đổi sang cõi khác (hai chặng, đổi cảnh ở lõi mây); `local`: cùng cõi, khác trạm (một khối mây ở đỉnh đường bay). */
export type FlightKind = "cross" | "local";

export type Flight = {
  request: Request;
  kind: FlightKind;
  startSec: number;
  from: CameraStation;
  to: CameraStation;
  committed: boolean;
  /** `lookBlend` tại lúc chốt look nền (0 với chuyến mới); trọng số look = phần còn lại của `lookBlend` sau mốc này, để đổi đích giữa cửa sổ không làm look nhảy. */
  blendFloor: number;
  /** `lookBlend` của khung vừa vẽ gần nhất. */
  shownBlend: number;
};

export const blankStation = (): CameraStation => ({ position: [0, 0, 0], target: [0, 0, 0], fov: 0 });

export function copyStation(source: CameraStation, out: CameraStation): CameraStation {
  for (let axis = 0; axis < 3; axis += 1) {
    out.position[axis] = source.position[axis];
    out.target[axis] = source.target[axis];
  }
  out.fov = source.fov;
  return out;
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value || 0));

/** Tiến độ tuyệt đối u của chuyến tại `tSec`, kẹp vào [0, 1]; mọi quyết định theo u (chặng camera, commit, look) dùng đúng giá trị này. */
export function progressOf(flight: Flight, tSec: number): number {
  return clamp01((tSec - flight.startSec) / TRANSITION_SEC);
}

export function toDisplayed(request: Request): Displayed {
  return { realm: request.realm, realmId: request.realmId, stationKey: request.choice.realm, still: request.choice.still, station: request.station };
}

export function makeRequest(choice: RealmChoice, realmId: RealmId, realm: Realm, owned: boolean): { request: Request; done: Promise<RealmSwitch> } {
  let settle: (result: RealmSwitch) => void = () => {};
  const done = new Promise<RealmSwitch>((resolve) => {
    settle = resolve;
  });
  return { request: { choice, realmId, realm, owned, station: realm.stationFor(choice.realm), settle }, done };
}
