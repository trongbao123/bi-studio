import type { Object3D, Scene } from "three";
import type { XianxiaActor } from "@/lib/scene3d/xianxia/actor";
import { createDragon } from "@/lib/scene3d/xianxia/dragon";
import { createModelDragon } from "@/lib/scene3d/xianxia/dragon-model";
import { createPhoenix } from "@/lib/scene3d/xianxia/phoenix";
import type { RenderQuality } from "@/lib/scene3d/xianxia/quality";
import type { Realm } from "@/lib/scene3d/xianxia/realms/realm-contract";
import type { ActorCast } from "@/lib/scene3d/xianxia/realms/realm-look";

type ActorPaths = ReturnType<Realm["actorPathsFor"]>;

export type WorldActors = {
  /** Chuyển rồng và phượng sang `scene` (rời cảnh cũ). */
  mountOn(scene: Scene): void;
  /** Đối tượng 3D của rồng và phượng, để biên dịch trước shader của chúng. */
  objects(): readonly Object3D[];
  /** Ẩn/hiện nhân vật theo cõi; nhân vật ẩn vẫn `update` nên đường bay không đứt. */
  setCast(cast: ActorCast): void;
  /** Trộn sang đường bay của cõi mới trong `blendSec` để vị trí không nhảy. */
  flyTo(paths: ActorPaths, blendSec: number): void;
  update(tSec: number): void;
  setQuality(quality: RenderQuality): void;
  dispose(): void;
};

export type WorldActorsOptions = { paths: ActorPaths; dragonModel?: Object3D; quality: RenderQuality };

/** Rồng + phượng dùng chung cho mọi cõi của world; rồng GLB nếu có, không thì rồng thủ tục. */
export function createWorldActors(opts: WorldActorsOptions): WorldActors {
  const dragon: XianxiaActor = opts.dragonModel ? createModelDragon({ model: opts.dragonModel, path: opts.paths.dragon }) : createDragon({ path: opts.paths.dragon });
  const phoenix: XianxiaActor = createPhoenix({ path: opts.paths.phoenix });
  const all = [dragon, phoenix];
  all.forEach((actor) => actor.setQuality(opts.quality));
  return {
    mountOn: (scene) => scene.add(dragon.object, phoenix.object),
    objects: () => [dragon.object, phoenix.object],
    setCast(cast) {
      dragon.object.visible = cast.dragon;
      phoenix.object.visible = cast.phoenix;
    },
    flyTo(paths, blendSec) {
      dragon.setPath(paths.dragon, blendSec);
      phoenix.setPath(paths.phoenix, blendSec);
    },
    update: (tSec) => all.forEach((actor) => actor.update(tSec)),
    setQuality: (quality) => all.forEach((actor) => actor.setQuality(quality)),
    dispose: () => all.forEach((actor) => actor.dispose()),
  };
}
