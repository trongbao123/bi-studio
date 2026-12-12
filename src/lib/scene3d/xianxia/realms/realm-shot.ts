import { PerspectiveCamera, type Object3D } from "three";
import type { XianxiaActor } from "@/lib/scene3d/xianxia/actor";
import { createDragon } from "@/lib/scene3d/xianxia/dragon";
import { createModelDragon } from "@/lib/scene3d/xianxia/dragon-model";
import { createPhoenix } from "@/lib/scene3d/xianxia/phoenix";
import { FILM_QUALITY } from "@/lib/scene3d/xianxia/quality";
import type { RealmId } from "@/lib/scene3d/xianxia/realm";
import type { Realm } from "@/lib/scene3d/xianxia/realms/realm-contract";
import { createTienCanhRealm, TIEN_CANH_STATIONS } from "@/lib/scene3d/xianxia/realms/tien-canh";
import type { ActorStage } from "@/lib/scene3d/xianxia/stage";

const CAMERA_NEAR = 0.5;
const CAMERA_FAR = 2500;

function failUnknownStation(realmId: string): never {
  throw new Error(`Không có trạm camera "${realmId}"`);
}

export type RealmShotOptions = { realmId: RealmId; seed: number; aspect: number; dragonModel?: Object3D };

/**
 * Sân khấu chụp một cõi: camera ở trạm `realmId` của cõi Tiên cảnh (mọi cõi đều có trạm trong bảng, nên chụp được cả các góc còn lại),
 * rồng và phượng bay theo `actorPaths` của cõi. Dùng cho lệnh chụp và phim; trang web dùng world riêng.
 *
 * @param opts.dragonModel GLB rồng đã nạp; bỏ trống thì dùng rồng thủ tục dự phòng.
 */
export function createRealmShot(opts: RealmShotOptions): ActorStage {
  const realm: Realm = createTienCanhRealm({ seed: opts.seed });
  realm.setQuality(FILM_QUALITY);
  const station = TIEN_CANH_STATIONS[opts.realmId] ? realm.stationFor(opts.realmId) : failUnknownStation(opts.realmId);
  const camera = new PerspectiveCamera(station.fov, opts.aspect, CAMERA_NEAR, CAMERA_FAR);
  camera.position.set(...station.position);
  camera.lookAt(...station.target);
  const actors: XianxiaActor[] = [];
  const addActor = (actor: XianxiaActor) => {
    actors.push(actor);
    realm.scene.add(actor.object);
  };
  const { dragon, phoenix } = realm.actorPaths;
  addActor(opts.dragonModel ? createModelDragon({ model: opts.dragonModel, path: dragon }) : createDragon({ path: dragon }));
  addActor(createPhoenix({ path: phoenix }));
  return {
    scene: realm.scene,
    camera,
    update(tSec) {
      realm.update(tSec);
      actors.forEach((actor) => actor.update(tSec));
    },
    addActor,
    dispose() {
      actors.forEach((actor) => actor.dispose());
      realm.dispose();
    },
  };
}
