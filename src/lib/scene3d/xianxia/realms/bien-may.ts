import { AmbientLight, Color, DirectionalLight, DoubleSide, FogExp2, HemisphereLight, Mesh, Scene, ShaderMaterial, SphereGeometry, Vector3, type IUniform, type Object3D } from "three";
import type { FlightPath } from "@/lib/scene3d/xianxia/flight-path";
import type { RenderQuality } from "@/lib/scene3d/xianxia/quality";
import type { RealmId } from "@/lib/scene3d/xianxia/realm";
import {
  BIEN_MAY_CLOUD_SEA,
  BIEN_MAY_DRAGON_PATH,
  BIEN_MAY_DUST,
  BIEN_MAY_DUST_BOX,
  BIEN_MAY_FOG,
  BIEN_MAY_LIGHT_DIRECTION,
  BIEN_MAY_LOOK,
  BIEN_MAY_PEAK,
  BIEN_MAY_PEAK_AT,
  BIEN_MAY_PHOENIX_PATH,
  BIEN_MAY_RAY_STYLE,
  BIEN_MAY_RINGS,
  BIEN_MAY_SKY_PALETTE,
  BIEN_MAY_STATION,
  BIEN_MAY_SUN_DIRECTION,
  BIEN_MAY_WEB_ACTOR_PATHS,
  BIEN_MAY_WEB_PORTRAIT_ACTOR_PATHS,
} from "@/lib/scene3d/xianxia/realms/bien-may-layout";
import { createCloudSea } from "@/lib/scene3d/xianxia/realms/cloud-sea";
import { disposeTrees } from "@/lib/scene3d/xianxia/realms/dispose-trees";
import { PLANKTON_MOTION } from "@/lib/scene3d/xianxia/realms/drift-table";
import { visibleCount } from "@/lib/scene3d/xianxia/realms/particles";
import { createPeak } from "@/lib/scene3d/xianxia/realms/peak";
import type { ActorLayout, CameraStation, Realm } from "@/lib/scene3d/xianxia/realms/realm-contract";
import { createDriftLayer } from "@/lib/scene3d/xianxia/realms/sea-life";
import { createMoonRays } from "@/lib/scene3d/xianxia/realms/tien-canh-effects";
import type { ActorPathPair } from "@/lib/scene3d/xianxia/realms/tien-canh-layout";
import { createMountainRing } from "@/lib/scene3d/xianxia/realms/scenery";
import { DAWN_SKY_FRAGMENT, DAWN_SKY_VERTEX } from "@/lib/scene3d/xianxia/shaders/dawn-sky.glsl";

const BACKGROUND = "#8a7f88";
const SKY_RENDER_ORDER = -10;
const SKY_SEGMENTS = { width: 48, height: 32 };
const SUN_LIGHT = { color: "#ffc890", intensity: 2.6, distance: 220, aimHeight: 0.45 };
const HEMISPHERE = { sky: "#78b0f0", ground: "#8fa0b0", intensity: 1.0 };
const AMBIENT = { color: "#8090b8", intensity: 0.22 };
const SUN_AZIMUTH = Math.atan2(BIEN_MAY_SUN_DIRECTION[0], -BIEN_MAY_SUN_DIRECTION[2]);

function cloneStation(station: CameraStation): CameraStation {
  return { position: [...station.position], target: [...station.target], fov: station.fov };
}

function baseActorPaths(layout: ActorLayout): ActorPathPair {
  if (layout === "web") return BIEN_MAY_WEB_ACTOR_PATHS;
  if (layout === "web-portrait") return BIEN_MAY_WEB_PORTRAIT_ACTOR_PATHS;
  return { dragon: BIEN_MAY_DRAGON_PATH, phoenix: BIEN_MAY_PHOENIX_PATH };
}

/** Đường bay theo bố cục; seed của cõi cộng vào seed đường để pha dọc khác nhau giữa các cõi. */
function actorPathsOf(layout: ActorLayout, seed: number): ActorPathPair {
  const base = baseActorPaths(layout);
  return {
    dragon: { ...base.dragon, seed: base.dragon.seed + seed } satisfies FlightPath,
    phoenix: { ...base.phoenix, seed: base.phoenix.seed + seed } satisfies FlightPath,
  };
}

function createDawnSky(): Mesh {
  const palette = BIEN_MAY_SKY_PALETTE;
  const material = new ShaderMaterial({
    vertexShader: DAWN_SKY_VERTEX,
    fragmentShader: DAWN_SKY_FRAGMENT,
    uniforms: {
      uZenith: { value: new Color(...palette.zenith) },
      uMid: { value: new Color(...palette.mid) },
      uLow: { value: new Color(...palette.low) },
      uHorizon: { value: new Color(...palette.horizon) },
      uGlow: { value: new Color(...palette.glow) },
      uBelow: { value: new Color(...palette.below) },
      uSunDir: { value: new Vector3(...BIEN_MAY_SUN_DIRECTION) },
    },
    side: DoubleSide,
    depthTest: false,
    depthWrite: false,
  });
  const sky = new Mesh(new SphereGeometry(1, SKY_SEGMENTS.width, SKY_SEGMENTS.height), material);
  sky.name = "sky";
  sky.frustumCulled = false;
  sky.renderOrder = SKY_RENDER_ORDER;
  return sky;
}

function addLights(scene: Scene): void {
  const sun = new DirectionalLight(SUN_LIGHT.color, SUN_LIGHT.intensity);
  sun.target.position.set(BIEN_MAY_PEAK_AT[0], BIEN_MAY_PEAK_AT[1] + BIEN_MAY_PEAK.height * SUN_LIGHT.aimHeight, BIEN_MAY_PEAK_AT[2]);
  sun.position.copy(sun.target.position).addScaledVector(new Vector3(...BIEN_MAY_LIGHT_DIRECTION), SUN_LIGHT.distance);
  scene.add(sun, sun.target, new HemisphereLight(HEMISPHERE.sky, HEMISPHERE.ground, HEMISPHERE.intensity), new AmbientLight(AMBIENT.color, AMBIENT.intensity));
}

/**
 * Cõi Biển mây: bình minh cam–hồng đào–vàng trên trời xanh lam nhạt, mặt trời mọc thấp có tia nắng, đỉnh núi chính cùng đỉnh phụ nhô khỏi biển mây ba lớp,
 * dãy núi xa ngả hồng, bụi nắng thưa. Nhân vật (rồng, phượng) không nằm trong cảnh: người dùng đặt chúng theo `actorPathsFor`; phượng vòng quanh đỉnh.
 *
 * @param opts.seed Hạt giống cho biển mây và bụi nắng; cùng seed cho cùng cảnh.
 */
export function createBienMayRealm(opts: { seed: number }): Realm {
  const scene = new Scene();
  scene.background = new Color(BACKGROUND);
  scene.fog = new FogExp2(BIEN_MAY_FOG.color, BIEN_MAY_FOG.density);
  const time: IUniform<number> = { value: 0 };
  const sunDirection = new Vector3(...BIEN_MAY_SUN_DIRECTION);

  const peak = createPeak(BIEN_MAY_PEAK);
  peak.position.set(...BIEN_MAY_PEAK_AT);
  const cloudSea = createCloudSea({ seed: opts.seed, time, sunDirection: BIEN_MAY_SUN_DIRECTION, ...BIEN_MAY_CLOUD_SEA });
  const dust = createDriftLayer(opts.seed, time, { name: "dawn-dust", color: BIEN_MAY_DUST.color, size: BIEN_MAY_DUST.size, ring: 0, box: BIEN_MAY_DUST_BOX, motion: PLANKTON_MOTION, count: BIEN_MAY_DUST.count }).mesh;
  const rings = [...BIEN_MAY_RINGS].reverse().map((ring) => createMountainRing({ ...ring, haze: new Color(ring.haze), peak: new Color(ring.peak), rim: new Color(ring.rim), valleyAzimuth: SUN_AZIMUTH }));
  const owned: Object3D[] = [createDawnSky(), createMoonRays(sunDirection, time, BIEN_MAY_RAY_STYLE), ...rings, peak, cloudSea.group, dust];
  scene.add(...owned);
  addLights(scene);

  const realm: Realm = {
    id: "bien-may",
    scene,
    look: BIEN_MAY_LOOK,
    stationFor: () => cloneStation(BIEN_MAY_STATION),
    actorPathsFor: (_requested: RealmId, layout: ActorLayout) => actorPathsOf(layout, opts.seed),
    update(tSec) {
      time.value = tSec;
    },
    setQuality(quality: RenderQuality) {
      cloudSea.setDensity(quality.particleDensity);
      dust.count = visibleCount(BIEN_MAY_DUST.count, quality.particleDensity);
    },
    dispose() {
      disposeTrees(owned);
    },
  };
  realm.update(0);
  return realm;
}
