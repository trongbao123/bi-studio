import { AmbientLight, Color, CylinderGeometry, HemisphereLight, InstancedMesh, MathUtils, Matrix4, MeshStandardMaterial, PointLight, Quaternion, Scene, Vector3, type IUniform, type Object3D } from "three";
import type { FlightPath } from "@/lib/scene3d/xianxia/flight-path";
import { createRandom } from "@/lib/scene3d/random";
import type { RenderQuality } from "@/lib/scene3d/xianxia/quality";
import type { RealmId } from "@/lib/scene3d/xianxia/realm";
import { DUNG_NHAM_BASALT, DUNG_NHAM_DRAGON_PATH, DUNG_NHAM_LAVA_SIZE, DUNG_NHAM_LOOK, DUNG_NHAM_PHOENIX_PATH, DUNG_NHAM_STATION, DUNG_NHAM_WEB_ACTOR_PATHS, DUNG_NHAM_WEB_PORTRAIT_ACTOR_PATHS } from "@/lib/scene3d/xianxia/realms/dung-nham-layout";
import { disposeTrees } from "@/lib/scene3d/xianxia/realms/dispose-trees";
import { createEmbers, createLavaSea } from "@/lib/scene3d/xianxia/realms/lava";
import type { ActorLayout, CameraStation, Realm } from "@/lib/scene3d/xianxia/realms/realm-contract";
import type { ActorPathPair } from "@/lib/scene3d/xianxia/realms/tien-canh-layout";

const BACKGROUND = "#140503";
const BASALT_SEED_OFFSET = 311;
const BASALT_SIDES = 6;
const BASALT = { color: "#241512", roughness: 0.9, tipRatio: 0.92 } as const;
const HEMISPHERE = { sky: "#3a1208", ground: "#ff6a1a", intensity: 1.1 };
const AMBIENT = { color: "#2a0d06", intensity: 0.4 };
const LAVA_LIGHT = { color: "#ff7a22", intensity: 420, distance: 170, height: 4, at: [0, -30] } as const;
const FULL_TURN = Math.PI * 2;
const HALF = 0.5;

function cloneStation(station: CameraStation): CameraStation {
  return { position: [...station.position], target: [...station.target], fov: station.fov };
}

function baseActorPaths(layout: ActorLayout): ActorPathPair {
  if (layout === "web") return DUNG_NHAM_WEB_ACTOR_PATHS;
  if (layout === "web-portrait") return DUNG_NHAM_WEB_PORTRAIT_ACTOR_PATHS;

  return { dragon: DUNG_NHAM_DRAGON_PATH, phoenix: DUNG_NHAM_PHOENIX_PATH };
}

/** Đường bay theo bố cục; seed của cõi cộng vào seed đường để pha dọc khác nhau giữa các cõi. */
function actorPathsOf(layout: ActorLayout, seed: number): ActorPathPair {
  const base = baseActorPaths(layout);

  return {
    dragon: { ...base.dragon, seed: base.dragon.seed + seed } satisfies FlightPath,
    phoenix: { ...base.phoenix, seed: base.phoenix.seed + seed } satisfies FlightPath,
  };
}

/** Cột bazan lục giác `InstancedMesh` rải trên mặt dung nham: chân ở y = 0, cao thấp và to nhỏ khác nhau, xoay ngẫu nhiên quanh trục. */
function createBasalt(seed: number): InstancedMesh {
  const spec = DUNG_NHAM_BASALT;
  const rand = createRandom(seed + BASALT_SEED_OFFSET);
  const geometry = new CylinderGeometry(BASALT.tipRatio, 1, 1, BASALT_SIDES).translate(0, HALF, 0);
  const material = new MeshStandardMaterial({ color: BASALT.color, roughness: BASALT.roughness, flatShading: true });
  const mesh = new InstancedMesh(geometry, material, spec.count);
  const placer = new Matrix4();
  const turn = new Quaternion();
  const base = new Vector3();
  const scale = new Vector3();
  const up = new Vector3(0, 1, 0);
  for (let index = 0; index < spec.count; index += 1) {
    const radius = MathUtils.lerp(spec.radius.min, spec.radius.max, rand());
    const height = MathUtils.lerp(spec.height.min, spec.height.max, rand());
    const x = MathUtils.lerp(spec.x.min, spec.x.max, rand());
    const z = MathUtils.lerp(spec.z.min, spec.z.max, rand());
    const rotation = turn.setFromAxisAngle(up, rand() * FULL_TURN);

    base.set(x, 0, z);
    scale.set(radius, height, radius);
    mesh.setMatrixAt(index, placer.compose(base, rotation, scale));
  }
  mesh.name = "basalt";
  mesh.frustumCulled = false;

  return mesh;
}

function addLights(scene: Scene): void {
  const lava = new PointLight(LAVA_LIGHT.color, LAVA_LIGHT.intensity, LAVA_LIGHT.distance, 2);
  lava.position.set(LAVA_LIGHT.at[0], LAVA_LIGHT.height, LAVA_LIGHT.at[1]);
  scene.add(lava, new HemisphereLight(HEMISPHERE.sky, HEMISPHERE.ground, HEMISPHERE.intensity), new AmbientLight(AMBIENT.color, AMBIENT.intensity));
}

/**
 * Cõi Dung nham: biển dung nham nứt (vỏ nguội đen–nâu, khe cam–vàng phát sáng) trải đến chân trời, cột bazan lục giác nhô lên, than hồng bay lên và khói đỏ sẫm.
 * Nhân vật (rồng, phượng) không nằm trong cảnh: người dùng đặt chúng theo `actorPathsFor`.
 *
 * @param opts.seed Hạt giống cho cột bazan và than hồng; cùng seed cho cùng cảnh.
 */
export function createDungNhamRealm(opts: { seed: number }): Realm {
  const scene = new Scene();
  scene.background = new Color(BACKGROUND);
  const time: IUniform<number> = { value: 0 };
  const embers = createEmbers({ seed: opts.seed, time });
  const owned: Object3D[] = [createLavaSea({ size: DUNG_NHAM_LAVA_SIZE, time }), createBasalt(opts.seed), embers.group];
  scene.add(...owned);
  addLights(scene);

  const realm: Realm = {
    id: "dung-nham",
    scene,
    look: DUNG_NHAM_LOOK,
    stationFor: () => cloneStation(DUNG_NHAM_STATION),
    actorPathsFor: (_requested: RealmId, layout: ActorLayout) => actorPathsOf(layout, opts.seed),
    update(tSec) {
      embers.update(tSec);
    },
    setQuality(quality: RenderQuality) {
      embers.setQuality(quality);
    },
    dispose() {
      disposeTrees(owned);
    },
  };
  realm.update(0);

  return realm;
}
