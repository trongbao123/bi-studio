import { AmbientLight, Color, DirectionalLight, FogExp2, HemisphereLight, Scene, Vector3, type InstancedMesh, type Mesh } from "three";
import type { FlightPath } from "@/lib/scene3d/xianxia/flight-path";
import type { RenderQuality } from "@/lib/scene3d/xianxia/quality";
import type { RealmId } from "@/lib/scene3d/xianxia/realm";
import { disposeTrees } from "@/lib/scene3d/xianxia/realms/dispose-trees";
import {
  DAY_BIEN_DRAGON_PATH,
  DAY_BIEN_FOG,
  DAY_BIEN_LIGHT_DIRECTION,
  DAY_BIEN_LOOK,
  DAY_BIEN_PHOENIX_PATH,
  DAY_BIEN_STATION,
  DAY_BIEN_WEB_ACTOR_PATHS,
  DAY_BIEN_WEB_PORTRAIT_ACTOR_PATHS,
} from "@/lib/scene3d/xianxia/realms/day-bien-layout";
import { createCliffs, createLightShafts, createSeabed, createSurfaceBelow, createWaterGradient, setLightShaftDensity } from "@/lib/scene3d/xianxia/realms/day-bien-terrain";
import { visibleCount } from "@/lib/scene3d/xianxia/realms/particles";
import { createReef, SEAWEED_COUNT } from "@/lib/scene3d/xianxia/realms/reef";
import { createSeaLife } from "@/lib/scene3d/xianxia/realms/sea-life";
import type { ActorLayout, CameraStation, Realm } from "@/lib/scene3d/xianxia/realms/realm-contract";
import type { ActorPathPair } from "@/lib/scene3d/xianxia/realms/tien-canh-layout";

const BACKGROUND_DIM = 0.5;
const HEMISPHERE = { sky: "#4fc3d6", ground: "#0a2c3c", intensity: 0.3 };
const AMBIENT = { color: "#1d6a7e", intensity: 0.15 };
const SUN = { color: "#d4ffff", intensity: 1.35, distance: 120, aim: [0, 6, -30] } as const;

function cloneStation(station: CameraStation): CameraStation {
  return { position: [...station.position], target: [...station.target], fov: station.fov };
}

function baseActorPaths(layout: ActorLayout): ActorPathPair {
  if (layout === "web") return DAY_BIEN_WEB_ACTOR_PATHS;
  if (layout === "web-portrait") return DAY_BIEN_WEB_PORTRAIT_ACTOR_PATHS;
  return { dragon: DAY_BIEN_DRAGON_PATH, phoenix: DAY_BIEN_PHOENIX_PATH };
}

/** Đường bay theo bố cục; seed của cõi cộng vào seed đường để pha dọc khác nhau giữa các cõi. */
function actorPathsOf(layout: ActorLayout, seed: number): ActorPathPair {
  const base = baseActorPaths(layout);
  return {
    dragon: { ...base.dragon, seed: base.dragon.seed + seed } satisfies FlightPath,
    phoenix: { ...base.phoenix, seed: base.phoenix.seed + seed } satisfies FlightPath,
  };
}

function addLights(scene: Scene): void {
  const sun = new DirectionalLight(SUN.color, SUN.intensity);
  sun.target.position.set(...SUN.aim);
  sun.position.copy(sun.target.position).addScaledVector(new Vector3(...DAY_BIEN_LIGHT_DIRECTION), SUN.distance);
  scene.add(sun, sun.target, new HemisphereLight(HEMISPHERE.sky, HEMISPHERE.ground, HEMISPHERE.intensity), new AmbientLight(AMBIENT.color, AMBIENT.intensity));
}

/**
 * Cõi Đáy biển: nước xanh ngọc có sương, đáy cát, vách vực tối bên phải trạm, rạn san hô và rong,
 * mặt nước sáng gợn nhìn từ dưới, các tia sáng xiên, đàn cá, sứa phát sáng, bong bóng và phù du. Nhân vật không nằm trong cảnh: người dùng đặt chúng theo `actorPathsFor`.
 *
 * @param opts.seed Hạt giống cho vách, san hô, rong, tia sáng, sinh vật biển; cùng seed cho cùng cảnh.
 */
export function createDayBienRealm(opts: { seed: number }): Realm {
  const scene = new Scene();
  scene.background = new Color(DAY_BIEN_FOG.color).multiplyScalar(BACKGROUND_DIM);
  scene.fog = new FogExp2(DAY_BIEN_FOG.color, DAY_BIEN_FOG.density);
  const time = { value: 0 };
  const reef = createReef({ seed: opts.seed, time });
  const seaweed = reef.getObjectByName("seaweed") as InstancedMesh;
  const shafts: Mesh = createLightShafts(opts.seed, time);
  const seaLife = createSeaLife({ seed: opts.seed, time });
  const owned = [createWaterGradient(), createSurfaceBelow(time), createSeabed(time), ...createCliffs(opts.seed), reef, shafts, seaLife.group];
  scene.add(...owned);
  addLights(scene);

  const realm: Realm = {
    id: "day-bien",
    scene,
    look: DAY_BIEN_LOOK,
    stationFor: () => cloneStation(DAY_BIEN_STATION),
    actorPathsFor: (_requested: RealmId, layout: ActorLayout) => actorPathsOf(layout, opts.seed),
    update(tSec) {
      time.value = tSec;
      seaLife.update(tSec);
    },
    setQuality(quality: RenderQuality) {
      seaweed.count = visibleCount(SEAWEED_COUNT, quality.particleDensity);
      setLightShaftDensity(shafts, quality.particleDensity);
      seaLife.setQuality(quality);
    },
    dispose() {
      disposeTrees(owned);
    },
  };
  realm.update(0);
  return realm;
}
