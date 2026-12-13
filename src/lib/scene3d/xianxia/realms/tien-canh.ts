import {
  AmbientLight,
  Color,
  DirectionalLight,
  DoubleSide,
  FogExp2,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  PlaneGeometry,
  PointLight,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  type IUniform,
  type Object3D,
} from "three";
import type { FlightPath } from "@/lib/scene3d/xianxia/flight-path";
import type { RenderQuality } from "@/lib/scene3d/xianxia/quality";
import type { RealmId } from "@/lib/scene3d/xianxia/realm";
import { createGlowSprites, setVisibleFraction, type GlowItem } from "@/lib/scene3d/xianxia/realms/glow";
import { disposeTrees } from "@/lib/scene3d/xianxia/realms/dispose-trees";
import { markLayer } from "@/lib/scene3d/xianxia/realms/particles";
import { createMirror } from "@/lib/scene3d/xianxia/realms/mirror";
import { setSakuraDensity } from "@/lib/scene3d/xianxia/realms/sakura-tree";
import { createPagoda } from "@/lib/scene3d/xianxia/realms/pagoda";
import { createLakeMist, createMoonRays, setLakeMistDensity } from "@/lib/scene3d/xianxia/realms/tien-canh-effects";
import { createTienCanhAtmosphere } from "@/lib/scene3d/xianxia/realms/tien-canh-atmosphere";
import { createFloatingIslands, createMistBands } from "@/lib/scene3d/xianxia/realms/tien-canh-vista";
import { TIEN_CANH_LOOK } from "@/lib/scene3d/xianxia/realms/tien-canh-look";
import type { ActorLayout, CameraStation, Realm } from "@/lib/scene3d/xianxia/realms/realm-contract";
import { createIsland, createMountainRing, ISLAND_TOP_Y, lakeLamps, villageLights } from "@/lib/scene3d/xianxia/realms/scenery";
import {
  FOG_SETTINGS,
  MOON_DIRECTION,
  MOUNTAIN_RINGS,
  MOON_DISTANCE,
  MOON_RADIUS,
  PAGODA_ORIGIN,
  TIEN_CANH_DRAGON_PATH,
  TIEN_CANH_PHOENIX_PATH,
  TIEN_CANH_STATIONS,
  TIEN_CANH_WEB_ACTOR_PATHS,
  TIEN_CANH_WEB_PORTRAIT_ACTOR_PATHS,
  type ActorPathPair,
  WATER_LEVEL,
} from "@/lib/scene3d/xianxia/realms/tien-canh-layout";
import { MOON_FRAGMENT, MOON_VERTEX, SKY_FRAGMENT, SKY_VERTEX } from "@/lib/scene3d/xianxia/shaders/sky.glsl";
import { WATER_FRAGMENT, WATER_VERTEX } from "@/lib/scene3d/xianxia/shaders/water.glsl";

export { TIEN_CANH_STATIONS };

const WATER_SIZE = 4000;
const WATER_RENDER_ORDER = 1;
const SKY_RENDER_ORDER = -10;
const MOON_RENDER_ORDER = -9;
const MOON_LIGHT_AIM_HEIGHT = 20;
const MOON_LIGHT_DISTANCE = 100;
const MOON_LIGHT = { color: "#9db4ff", intensity: 1.0 };
const ROOF_FILL = { color: "#8fa6ff", intensity: 0.9, offset: [-20, 55, 85] } as const;
const HEMISPHERE = { sky: "#3f7fc8", ground: "#10243a", intensity: 0.55 };
const AMBIENT = { color: "#1f4a6a", intensity: 0.35 };
const WARM_LIGHTS = [{ height: 8, intensity: 90 }, { height: 22, intensity: 80 }, { height: 36, intensity: 60 }] as const;
const WARM_LIGHT = { color: "#ff9440", distance: 70, forward: 14 };
const LANTERN_HALO = { size: 1.1, color: [2.0, 0.75, 0.16] } as const;
const WATER_GLOW = { strength: 0.55, radius: 30 };
const VILLAGE_RING = MOUNTAIN_RINGS[1];
const MOON_AZIMUTH = Math.atan2(MOON_DIRECTION[0], -MOON_DIRECTION[2]);
const WATER_DETAIL_FLOOR = 0.3;

const moonDirection = (): Vector3 => new Vector3(...MOON_DIRECTION).normalize();

type HaloStyle = { size: number; color: readonly [number, number, number] };

function glowFromInstances(mesh: InstancedMesh, origin: readonly number[], halo: HaloStyle): GlowItem[] {
  const matrix = new Matrix4();
  const point = new Vector3();
  return Array.from({ length: mesh.count }, (_, index) => {
    mesh.getMatrixAt(index, matrix);
    point.setFromMatrixPosition(matrix);
    return { position: [point.x + origin[0], point.y + origin[1], point.z + origin[2]], size: halo.size, color: [...halo.color] };
  });
}

function makeSky(moon: IUniform<Vector3>): Mesh {
  const material = new ShaderMaterial({ vertexShader: SKY_VERTEX, fragmentShader: SKY_FRAGMENT, uniforms: { uMoonDir: moon }, side: DoubleSide, depthTest: false, depthWrite: false });
  const sky = new Mesh(new SphereGeometry(1, 48, 32), material);
  sky.name = "sky";
  sky.frustumCulled = false;
  sky.renderOrder = SKY_RENDER_ORDER;
  return sky;
}

function makeMoon(direction: Vector3): Mesh {
  const material = new ShaderMaterial({ vertexShader: MOON_VERTEX, fragmentShader: MOON_FRAGMENT, depthTest: false, depthWrite: false });
  const moon = new Mesh(new SphereGeometry(MOON_RADIUS, 48, 32), material);
  moon.name = "moon";
  moon.position.copy(direction).multiplyScalar(MOON_DISTANCE);
  moon.frustumCulled = false;
  moon.renderOrder = MOON_RENDER_ORDER;
  moon.onBeforeRender = (_renderer, _scene, camera) => {
    moon.position.copy(camera.position).addScaledVector(direction, MOON_DISTANCE);
    moon.updateMatrixWorld();
  };
  return moon;
}

/** Chi tiết sóng theo mật độ hạt của bậc động; ảnh tĩnh vẽ một lần nên giữ đầy đủ. */
function waterDetailOf(q: RenderQuality): number {
  if (q.still) return 1;
  return Math.min(1, WATER_DETAIL_FLOOR + q.particleDensity * (1 - WATER_DETAIL_FLOOR));
}

type WaterRig = { mesh: Mesh; detail: IUniform<number> };

function makeWater(moon: IUniform<Vector3>, time: IUniform<number>): WaterRig {
  const detail = { value: 1 };
  const glow = { value: new Vector3(PAGODA_ORIGIN[0], WATER_GLOW.strength, PAGODA_ORIGIN[2]) };
  const material = new ShaderMaterial({
    vertexShader: WATER_VERTEX,
    fragmentShader: WATER_FRAGMENT,
    uniforms: { uTime: time, uMoonDir: moon, uDetail: detail, uGlow: glow, uGlowRadius: { value: WATER_GLOW.radius } },
    transparent: true,
    depthWrite: false,
  });
  const mesh = new Mesh(new PlaneGeometry(WATER_SIZE, WATER_SIZE), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = WATER_LEVEL;
  mesh.name = "water";
  mesh.renderOrder = WATER_RENDER_ORDER;
  mesh.frustumCulled = false;
  return { mesh, detail };
}

function addLights(scene: Scene, direction: Vector3): void {
  const moonLight = new DirectionalLight(MOON_LIGHT.color, MOON_LIGHT.intensity);
  moonLight.target.position.set(PAGODA_ORIGIN[0], MOON_LIGHT_AIM_HEIGHT, PAGODA_ORIGIN[2]);
  moonLight.position.copy(moonLight.target.position).addScaledVector(direction, MOON_LIGHT_DISTANCE);
  scene.add(moonLight, moonLight.target, new HemisphereLight(HEMISPHERE.sky, HEMISPHERE.ground, HEMISPHERE.intensity), new AmbientLight(AMBIENT.color, AMBIENT.intensity));
  const fill = new DirectionalLight(ROOF_FILL.color, ROOF_FILL.intensity);
  fill.target.position.set(PAGODA_ORIGIN[0], MOON_LIGHT_AIM_HEIGHT, PAGODA_ORIGIN[2]);
  fill.position.set(PAGODA_ORIGIN[0] + ROOF_FILL.offset[0], MOON_LIGHT_AIM_HEIGHT + ROOF_FILL.offset[1], PAGODA_ORIGIN[2] + ROOF_FILL.offset[2]);
  scene.add(fill, fill.target);
  for (const lamp of WARM_LIGHTS) {
    const light = new PointLight(WARM_LIGHT.color, lamp.intensity, WARM_LIGHT.distance, 2);
    light.position.set(PAGODA_ORIGIN[0], lamp.height, PAGODA_ORIGIN[2] + WARM_LIGHT.forward);
    scene.add(light);
  }
}

function cloneStation(station: CameraStation): CameraStation {
  return { position: [...station.position], target: [...station.target], fov: station.fov };
}

function makeMountains(): Mesh[] {
  return [...MOUNTAIN_RINGS].reverse().map((ring) =>
    createMountainRing({ ...ring, haze: new Color(ring.haze), peak: new Color(ring.peak), rim: new Color(ring.rim), valleyAzimuth: MOON_AZIMUTH }),
  );
}

function baseActorPaths(requested: RealmId, layout: ActorLayout): ActorPathPair {
  if (layout === "web") return TIEN_CANH_WEB_ACTOR_PATHS[requested];
  if (layout === "web-portrait") return TIEN_CANH_WEB_PORTRAIT_ACTOR_PATHS[requested];
  return { dragon: TIEN_CANH_DRAGON_PATH, phoenix: TIEN_CANH_PHOENIX_PATH };
}

/** Đường bay theo trạm và bố cục; seed của cõi cộng vào seed đường để pha dọc khác nhau giữa các cõi. */
function actorPathsOf(requested: RealmId, layout: ActorLayout, seed: number): ActorPathPair {
  const base = baseActorPaths(requested, layout);
  return {
    dragon: { ...base.dragon, seed: base.dragon.seed + seed } satisfies FlightPath,
    phoenix: { ...base.phoenix, seed: base.phoenix.seed + seed } satisfies FlightPath,
  };
}

/**
 * Cõi Tiên cảnh phần 1: trời tím chàm có sao, trăng tròn lớn, hồ phản chiếu, đảo đá nâng tháp chùa 9 tầng đèn vàng,
 * núi xa và đèn dân cư. Nhân vật (rồng, phượng) không nằm trong cảnh: người dùng đặt chúng theo `actorPathsFor`.
 *
 * @param opts.seed Hạt giống cho đá, núi, đèn; cùng seed cho cùng cảnh.
 */
export function createTienCanhRealm(opts: { seed: number }): Realm {
  const scene = new Scene();
  scene.background = new Color(FOG_SETTINGS.color).multiplyScalar(0.3);
  scene.fog = new FogExp2(FOG_SETTINGS.color, FOG_SETTINGS.density);
  const time: IUniform<number> = { value: 0 };
  const direction = moonDirection();
  const moonUniform: IUniform<Vector3> = { value: direction };

  const pagoda = createPagoda();
  pagoda.position.set(PAGODA_ORIGIN[0], ISLAND_TOP_Y - 0.2, PAGODA_ORIGIN[2]);
  const island: Group = createIsland(opts.seed);
  island.position.set(PAGODA_ORIGIN[0], 0, PAGODA_ORIGIN[2]);
  const water = makeWater(moonUniform, time);

  const pagodaOrigin = [pagoda.position.x, pagoda.position.y, pagoda.position.z];
  const lanterns = pagoda.getObjectByName("lanterns") as InstancedMesh;
  const lanternGlow = createGlowSprites(glowFromInstances(lanterns, pagodaOrigin, LANTERN_HALO), time);
  const ambientGlow = createGlowSprites([...lakeLamps(opts.seed, PAGODA_ORIGIN), ...villageLights(opts.seed, VILLAGE_RING.radius)], time);

  const mirrorRoot = new Group();
  mirrorRoot.name = "mirror";
  mirrorRoot.scale.y = -1;
  mirrorRoot.add(createMirror(pagoda, time), createMirror(island, time, ["rock", "sakura-blossoms"]), lanternGlow.clone());

  ambientGlow.name = "ambient-glow";
  const atmosphere = createTienCanhAtmosphere({ seed: opts.seed });
  const lakeMist = markLayer(createLakeMist(time));
  const owned: Object3D[] = [makeSky(moonUniform), makeMoon(direction), createMoonRays(direction, time), ...makeMountains(), createMistBands(time), lakeMist, createFloatingIslands(opts.seed, time), water.mesh, island, pagoda, mirrorRoot, lanternGlow, ambientGlow];
  scene.add(...owned, atmosphere.group);
  addLights(scene, direction);

  return {
    id: "tien-canh",
    scene,
    look: TIEN_CANH_LOOK,
    stationFor: (requested: RealmId) => cloneStation(TIEN_CANH_STATIONS[requested]),
    actorPathsFor: (requested: RealmId, layout: ActorLayout) => actorPathsOf(requested, layout, opts.seed),
    update(tSec) {
      time.value = tSec;
      atmosphere.update(tSec);
    },
    setQuality(q: RenderQuality) {
      setVisibleFraction(ambientGlow, q.particleDensity);
      atmosphere.setQuality(q);
      setLakeMistDensity(lakeMist, q.particleDensity);
      setSakuraDensity(island.getObjectByName("sakura-grove") as Group, q.particleDensity);
      water.detail.value = waterDetailOf(q);
    },
    dispose() {
      disposeTrees(owned);
      atmosphere.dispose();
    },
  };
}
