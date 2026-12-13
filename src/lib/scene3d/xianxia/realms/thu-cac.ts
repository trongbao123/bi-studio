import { AmbientLight, Color, DirectionalLight, FogExp2, HemisphereLight, InstancedMesh, Matrix4, PointLight, Scene, Vector3, type IUniform, type Object3D } from "three";
import type { FlightPath } from "@/lib/scene3d/xianxia/flight-path";
import type { RenderQuality } from "@/lib/scene3d/xianxia/quality";
import type { RealmId } from "@/lib/scene3d/xianxia/realm";
import { createCloudSea } from "@/lib/scene3d/xianxia/realms/cloud-sea";
import { disposeTrees } from "@/lib/scene3d/xianxia/realms/dispose-trees";
import { PLANKTON_MOTION } from "@/lib/scene3d/xianxia/realms/drift-table";
import { createDriftLayer } from "@/lib/scene3d/xianxia/realms/sea-life";
import { createGlowSprites, setVisibleFraction, type GlowItem } from "@/lib/scene3d/xianxia/realms/glow";
import { visibleCount } from "@/lib/scene3d/xianxia/realms/particles";
import { createThuCacAtmosphere } from "@/lib/scene3d/xianxia/realms/thu-cac-atmosphere";
import { createLibraryPavilion } from "@/lib/scene3d/xianxia/realms/library-pavilion";
import { createMoon, createSkyDome } from "@/lib/scene3d/xianxia/realms/night-sky";
import type { ActorLayout, CameraStation, Realm } from "@/lib/scene3d/xianxia/realms/realm-contract";
import { createBridges } from "@/lib/scene3d/xianxia/realms/thu-cac-bridges";
import {
  CLOUD_SEA_Y,
  SPRAY_BOXES,
  THU_CAC_BRIDGES,
  THU_CAC_CLOUD_SEA,
  THU_CAC_DRAGON_PATH,
  THU_CAC_FOG,
  THU_CAC_ISLANDS,
  THU_CAC_LOOK,
  THU_CAC_MOON_DIRECTION,
  THU_CAC_PAVILION_AT,
  THU_CAC_PHOENIX_PATH,
  THU_CAC_SKY_PALETTE,
  THU_CAC_STATION,
  THU_CAC_WEB_ACTOR_PATHS,
  THU_CAC_WEB_PORTRAIT_ACTOR_PATHS,
} from "@/lib/scene3d/xianxia/realms/thu-cac-layout";
import type { ActorPathPair } from "@/lib/scene3d/xianxia/realms/tien-canh-layout";
import { createFloatingIslands } from "@/lib/scene3d/xianxia/realms/tien-canh-vista";

const BACKGROUND_DIM = 0.3;
const MOON_LIGHT = { color: "#9db4ff", intensity: 1.1, distance: 160 };
const HEMISPHERE = { sky: "#3a6fb0", ground: "#0f2a44", intensity: 0.36 };
const AMBIENT = { color: "#1f4a7a", intensity: 0.24 };
const PAVILION_SCALE = 1.15;
const WARM_LIGHTS = [{ height: 6, intensity: 90 }, { height: 14, intensity: 70 }] as const;
const WARM_LIGHT = { color: "#ff9440", distance: 80, forward: 18 };
const LANTERN_HALO = { size: 1.3, color: [2.0, 0.75, 0.16] } as const;
const WINDOW_HALO = { height: 8, size: 20, color: [0.9, 0.38, 0.1] } as const;
const SPRAY = { name: "spray", color: [0.3, 0.42, 0.8], size: [0.25, 0.7], ring: 0, count: 30 } as const;
const MOON_TARGET_AIM: readonly [number, number, number] = [THU_CAC_PAVILION_AT[0], 12, THU_CAC_PAVILION_AT[2]];

function cloneStation(station: CameraStation): CameraStation {
  return { position: [...station.position], target: [...station.target], fov: station.fov };
}

function baseActorPaths(layout: ActorLayout): ActorPathPair {
  if (layout === "web") return THU_CAC_WEB_ACTOR_PATHS;
  if (layout === "web-portrait") return THU_CAC_WEB_PORTRAIT_ACTOR_PATHS;
  return { dragon: THU_CAC_DRAGON_PATH, phoenix: THU_CAC_PHOENIX_PATH };
}

/** Đường bay theo bố cục; seed của cõi cộng vào seed đường để pha dọc khác nhau giữa các cõi. */
function actorPathsOf(layout: ActorLayout, seed: number): ActorPathPair {
  const base = baseActorPaths(layout);
  return {
    dragon: { ...base.dragon, seed: base.dragon.seed + seed } satisfies FlightPath,
    phoenix: { ...base.phoenix, seed: base.phoenix.seed + seed } satisfies FlightPath,
  };
}

function lanternGlows(lanterns: InstancedMesh, origin: readonly number[], scale: number): GlowItem[] {
  const matrix = new Matrix4();
  const point = new Vector3();
  return Array.from({ length: lanterns.count }, (_, index) => {
    lanterns.getMatrixAt(index, matrix);
    point.setFromMatrixPosition(matrix);
    return { position: [point.x * scale + origin[0], point.y * scale + origin[1], point.z * scale + origin[2]], size: LANTERN_HALO.size * scale, color: [...LANTERN_HALO.color] };
  });
}

function addLights(scene: Scene): void {
  const direction = new Vector3(...THU_CAC_MOON_DIRECTION);
  const moonLight = new DirectionalLight(MOON_LIGHT.color, MOON_LIGHT.intensity);
  moonLight.target.position.set(...MOON_TARGET_AIM);
  moonLight.position.copy(moonLight.target.position).addScaledVector(direction, MOON_LIGHT.distance);
  scene.add(moonLight, moonLight.target, new HemisphereLight(HEMISPHERE.sky, HEMISPHERE.ground, HEMISPHERE.intensity), new AmbientLight(AMBIENT.color, AMBIENT.intensity));
  for (const lamp of WARM_LIGHTS) {
    const light = new PointLight(WARM_LIGHT.color, lamp.intensity, WARM_LIGHT.distance, 2);
    light.position.set(THU_CAC_PAVILION_AT[0], THU_CAC_PAVILION_AT[1] + lamp.height, THU_CAC_PAVILION_AT[2] + WARM_LIGHT.forward);
    scene.add(light);
  }
}

/**
 * Cõi Thư các: trời đêm chàm–tím có trăng lớn, các đảo bay nối nhau bằng cầu treo, điện thư các hai tầng mái cong đèn vàng trên đảo chính,
 * thác đổ từ đảo xuống biển mây bên dưới. Nhân vật (rồng, phượng) không nằm trong cảnh: người dùng đặt chúng theo `actorPathsFor`.
 *
 * @param opts.seed Hạt giống cho đá đảo và biển mây; cùng seed cho cùng cảnh.
 */
export function createThuCacRealm(opts: { seed: number }): Realm {
  const scene = new Scene();
  scene.background = new Color(THU_CAC_FOG.color).multiplyScalar(BACKGROUND_DIM);
  scene.fog = new FogExp2(THU_CAC_FOG.color, THU_CAC_FOG.density);
  const time: IUniform<number> = { value: 0 };
  const moonUniform: IUniform<Vector3> = { value: new Vector3(...THU_CAC_MOON_DIRECTION) };

  const pavilion = createLibraryPavilion();
  pavilion.position.set(...THU_CAC_PAVILION_AT);
  pavilion.scale.setScalar(PAVILION_SCALE);
  const glowItems: GlowItem[] = [
    ...lanternGlows(pavilion.getObjectByName("lanterns") as InstancedMesh, THU_CAC_PAVILION_AT, PAVILION_SCALE),
    { position: [THU_CAC_PAVILION_AT[0], THU_CAC_PAVILION_AT[1] + WINDOW_HALO.height * PAVILION_SCALE, THU_CAC_PAVILION_AT[2]], size: WINDOW_HALO.size * PAVILION_SCALE, color: [...WINDOW_HALO.color] },
  ];
  const glow = createGlowSprites(glowItems, time);
  const cloudSea = createCloudSea({ seed: opts.seed, y: CLOUD_SEA_Y, time, sunDirection: THU_CAC_MOON_DIRECTION, ...THU_CAC_CLOUD_SEA });
  const atmosphere = createThuCacAtmosphere({ seed: opts.seed, time });
  const sprays = SPRAY_BOXES.map((box, index) => createDriftLayer(opts.seed + index, time, { ...SPRAY, box, motion: PLANKTON_MOTION }).mesh);
  const owned: Object3D[] = [
    createSkyDome(moonUniform, THU_CAC_SKY_PALETTE),
    createMoon(moonUniform.value),
    createFloatingIslands(opts.seed, time, THU_CAC_ISLANDS, CLOUD_SEA_Y),
    pavilion,
    createBridges(THU_CAC_BRIDGES),
    glow,
    cloudSea.group,
    ...sprays,
    atmosphere.group,
  ];
  scene.add(...owned);
  addLights(scene);

  const realm: Realm = {
    id: "thu-cac",
    scene,
    look: THU_CAC_LOOK,
    stationFor: () => cloneStation(THU_CAC_STATION),
    actorPathsFor: (_requested: RealmId, layout: ActorLayout) => actorPathsOf(layout, opts.seed),
    update(tSec) {
      time.value = tSec;
      atmosphere.update(tSec);
    },
    setQuality(quality: RenderQuality) {
      cloudSea.setDensity(quality.particleDensity);
      setVisibleFraction(glow, quality.particleDensity);
      for (const spray of sprays) spray.count = visibleCount(SPRAY.count, quality.particleDensity);
      atmosphere.setQuality(quality);
    },
    dispose() {
      disposeTrees(owned);
    },
  };
  realm.update(0);
  return realm;
}
