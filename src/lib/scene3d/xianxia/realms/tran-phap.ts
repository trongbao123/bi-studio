import { AmbientLight, Color, CylinderGeometry, DirectionalLight, DoubleSide, Group, HemisphereLight, Mesh, MeshStandardMaterial, PointLight, Scene, ShaderMaterial, SphereGeometry, TorusGeometry, Vector3, type IUniform, type Object3D } from "three";
import type { FlightPath } from "@/lib/scene3d/xianxia/flight-path";
import type { RenderQuality } from "@/lib/scene3d/xianxia/quality";
import type { RealmId } from "@/lib/scene3d/xianxia/realm";
import { disposeTrees } from "@/lib/scene3d/xianxia/realms/dispose-trees";
import { createFormation } from "@/lib/scene3d/xianxia/realms/formation";
import type { ActorLayout, CameraStation, Realm } from "@/lib/scene3d/xianxia/realms/realm-contract";
import { createStarfield } from "@/lib/scene3d/xianxia/realms/starfield";
import type { ActorPathPair } from "@/lib/scene3d/xianxia/realms/tien-canh-layout";
import {
  TRAN_PHAP_CENTER,
  TRAN_PHAP_DRAGON_PATH,
  TRAN_PHAP_LIGHT_DIRECTION,
  TRAN_PHAP_LOOK,
  TRAN_PHAP_PHOENIX_PATH,
  TRAN_PHAP_PLATFORM,
  TRAN_PHAP_SKY_PALETTE,
  TRAN_PHAP_STARS,
  TRAN_PHAP_STATION,
  TRAN_PHAP_WEB_ACTOR_PATHS,
  TRAN_PHAP_WEB_PORTRAIT_ACTOR_PATHS,
} from "@/lib/scene3d/xianxia/realms/tran-phap-layout";
import { NEBULA_SKY_FRAGMENT, NEBULA_SKY_VERTEX } from "@/lib/scene3d/xianxia/shaders/formation.glsl";

const BACKGROUND = "#020a1c";
const SKY_RENDER_ORDER = -10;
const SKY_SEGMENTS = { width: 48, height: 32 };
const STONE = { roughness: 0.85, rimColor: "#c8923a", rimIntensity: 0.8, rimRadiusRatio: 1.003, rimTube: 0.35, rimSegments: { tube: 8, ring: 96 }, tierTaper: 0.96, wobble: 0.18, wobbleFrequency: { x: 0.37, y: 0.9, z: 0.41 } } as const;
const KEY_LIGHT = { color: "#7fa4ff", intensity: 1.1, distance: 220 };
const HEMISPHERE = { sky: "#2a4a86", ground: "#0a1a38", intensity: 0.5 };
const AMBIENT = { color: "#1a3466", intensity: 0.35 };
const CORE_LIGHT = { color: "#ffbc5a", intensity: 220, distance: 150, height: 14 };
const PLATFORM_SIDES = 64;
const ROCK_SIDES = 28;
const ROCK_RINGS = 4;

function cloneStation(station: CameraStation): CameraStation {
  return { position: [...station.position], target: [...station.target], fov: station.fov };
}

function baseActorPaths(layout: ActorLayout): ActorPathPair {
  if (layout === "web") return TRAN_PHAP_WEB_ACTOR_PATHS;
  if (layout === "web-portrait") return TRAN_PHAP_WEB_PORTRAIT_ACTOR_PATHS;

  return { dragon: TRAN_PHAP_DRAGON_PATH, phoenix: TRAN_PHAP_PHOENIX_PATH };
}

/** Đường bay theo bố cục; seed của cõi cộng vào seed đường để pha dọc khác nhau giữa các cõi. */
function actorPathsOf(layout: ActorLayout, seed: number): ActorPathPair {
  const base = baseActorPaths(layout);

  return {
    dragon: { ...base.dragon, seed: base.dragon.seed + seed } satisfies FlightPath,
    phoenix: { ...base.phoenix, seed: base.phoenix.seed + seed } satisfies FlightPath,
  };
}

function focusDirection(): Vector3 {
  const [x, y, z] = TRAN_PHAP_STATION.position;

  return new Vector3(TRAN_PHAP_CENTER[0] - x, TRAN_PHAP_CENTER[1] - y, TRAN_PHAP_CENTER[2] - z).normalize();
}

const NEBULA_COLOR_UNIFORMS = { uZenith: "zenith", uMid: "mid", uHorizon: "horizon", uNebulaA: "nebulaA", uNebulaB: "nebulaB", uGlow: "glow", uBelow: "below" } as const;

function nebulaUniforms(): Record<string, IUniform> {
  const focus = focusDirection();
  const uniforms: Record<string, IUniform> = { uFocus: { value: focus } };
  for (const [uniform, key] of Object.entries(NEBULA_COLOR_UNIFORMS)) uniforms[uniform] = { value: new Color(...TRAN_PHAP_SKY_PALETTE[key]) };

  return uniforms;
}

function createNebulaSky(): Mesh {
  const material = new ShaderMaterial({ vertexShader: NEBULA_SKY_VERTEX, fragmentShader: NEBULA_SKY_FRAGMENT, uniforms: nebulaUniforms(), side: DoubleSide, depthTest: false, depthWrite: false });
  const sky = new Mesh(new SphereGeometry(1, SKY_SEGMENTS.width, SKY_SEGMENTS.height), material);
  sky.name = "sky";
  sky.frustumCulled = false;
  sky.renderOrder = SKY_RENDER_ORDER;

  return sky;
}

function wobbleRock(geometry: CylinderGeometry): void {
  const positions = geometry.getAttribute("position");
  const { x: fx, y: fy, z: fz } = STONE.wobbleFrequency;
  for (let index = 0; index < positions.count; index += 1) {
    const wave = Math.sin(positions.getX(index) * fx + positions.getY(index) * fy) * Math.cos(positions.getZ(index) * fz);
    const wobble = 1 + STONE.wobble * wave;
    positions.setXYZ(index, positions.getX(index) * wobble, positions.getY(index), positions.getZ(index) * wobble);
  }
  geometry.computeVertexNormals();
}

function stoneMesh(geometry: CylinderGeometry, lift: number, material: MeshStandardMaterial): Mesh {
  return new Mesh(geometry.translate(0, lift, 0), material);
}

/** Bệ đá tròn hai bậc đặt tâm tại `TRAN_PHAP_CENTER`, dưới là khối đá nhọn lơ lửng; viền vàng nhạt quanh mép mặt bệ. */
function createPlatform(): Group {
  const spec = TRAN_PHAP_PLATFORM;
  const stone = new MeshStandardMaterial({ color: spec.color, roughness: STONE.roughness, flatShading: true });
  const tierBottom = spec.tierRadius * STONE.tierTaper;
  const slabLift = -spec.slabHeight / 2;
  const tierLift = -spec.slabHeight - spec.tierHeight / 2;
  const rockLift = -spec.slabHeight - spec.tierHeight - spec.rockDepth / 2;
  const slab = stoneMesh(new CylinderGeometry(spec.radius, spec.tierRadius, spec.slabHeight, PLATFORM_SIDES), slabLift, stone);
  const tier = stoneMesh(new CylinderGeometry(spec.tierRadius, tierBottom, spec.tierHeight, PLATFORM_SIDES), tierLift, stone);
  const rockGeometry = new CylinderGeometry(tierBottom, spec.rockTipRadius, spec.rockDepth, ROCK_SIDES, ROCK_RINGS);
  wobbleRock(rockGeometry);
  const rock = stoneMesh(rockGeometry, rockLift, stone);
  const rimMaterial = new MeshStandardMaterial({ color: STONE.rimColor, emissive: STONE.rimColor, emissiveIntensity: STONE.rimIntensity, roughness: 1 });
  const rimGeometry = new TorusGeometry(spec.radius * STONE.rimRadiusRatio, STONE.rimTube, STONE.rimSegments.tube, STONE.rimSegments.ring).rotateX(Math.PI / 2);
  const platform = new Group();
  platform.name = "platform";
  platform.position.set(...TRAN_PHAP_CENTER);
  platform.add(tier, slab, rock, new Mesh(rimGeometry, rimMaterial));

  return platform;
}

function addLights(scene: Scene): void {
  const key = new DirectionalLight(KEY_LIGHT.color, KEY_LIGHT.intensity);
  const towardLight = new Vector3(...TRAN_PHAP_LIGHT_DIRECTION);
  key.position.set(...TRAN_PHAP_CENTER).addScaledVector(towardLight, KEY_LIGHT.distance);
  key.target.position.set(...TRAN_PHAP_CENTER);
  const core = new PointLight(CORE_LIGHT.color, CORE_LIGHT.intensity, CORE_LIGHT.distance, 2);
  core.position.set(TRAN_PHAP_CENTER[0], TRAN_PHAP_CENTER[1] + CORE_LIGHT.height, TRAN_PHAP_CENTER[2]);
  scene.add(key, key.target, core, new HemisphereLight(HEMISPHERE.sky, HEMISPHERE.ground, HEMISPHERE.intensity), new AmbientLight(AMBIENT.color, AMBIENT.intensity));
}

/**
 * Cõi Trận pháp: bệ đá tròn lơ lửng giữa nền sao và tinh vân chàm–lam, bốn vòng phù văn vàng–lam xoay chậm ngược chiều, sáu cột sáng ở các nút cùng cột trục vươn lên,
 * ấn phù văn xoáy lên quanh trận. Nhân vật (rồng, phượng) không nằm trong cảnh: người dùng đặt chúng theo `actorPathsFor`.
 *
 * @param opts.seed Hạt giống cho nền sao và ấn phù văn; cùng seed cho cùng cảnh.
 */
export function createTranPhapRealm(opts: { seed: number }): Realm {
  const scene = new Scene();
  scene.background = new Color(BACKGROUND);
  const time: IUniform<number> = { value: 0 };
  const stars = createStarfield({ seed: opts.seed, time, ...TRAN_PHAP_STARS });
  const formation = createFormation({ seed: opts.seed, time });
  const owned: Object3D[] = [createNebulaSky(), stars, createPlatform(), formation.group];
  scene.add(...owned);
  addLights(scene);

  const realm: Realm = {
    id: "tran-phap",
    scene,
    look: TRAN_PHAP_LOOK,
    stationFor: () => cloneStation(TRAN_PHAP_STATION),
    actorPathsFor: (_requested: RealmId, layout: ActorLayout) => actorPathsOf(layout, opts.seed),
    update(tSec) {
      time.value = tSec;
      formation.update(tSec);
    },
    setQuality(quality: RenderQuality) {
      stars.geometry.setDrawRange(0, Math.round(TRAN_PHAP_STARS.count * quality.particleDensity));
      formation.setQuality(quality);
    },
    dispose() {
      disposeTrees(owned);
    },
  };
  realm.update(0);

  return realm;
}
