import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  type IUniform,
} from "three";
import { createRandom } from "@/lib/scene3d/random";
import type { Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import { createGlowSprites, type GlowItem } from "@/lib/scene3d/xianxia/realms/glow";
import { collectTreeAssets } from "@/lib/scene3d/xianxia/realms/dispose-trees";
import { createPagoda } from "@/lib/scene3d/xianxia/realms/pagoda";
import { createIslandDressing, islandDepth, mossWeight, rockTone, taperAt, withMoonRim } from "@/lib/scene3d/xianxia/realms/island-dressing";
import { jitter, paint } from "@/lib/scene3d/xianxia/realms/scenery";
import { markShared, sharedAsset } from "@/lib/scene3d/xianxia/realms/shared-assets";
import { MIST_FRAGMENT, MIST_VERTEX } from "@/lib/scene3d/xianxia/shaders/mist.glsl";
import { WATERFALL_FRAGMENT, WATERFALL_VERTEX } from "@/lib/scene3d/xianxia/shaders/waterfall.glsl";

/** Một đảo xa: tâm mặt đảo, bán kính, tỉ lệ tháp (0 = không tháp), có thác không, và là trụ đá mọc từ hồ (thay vì lơ lửng). */
export type IslandSpec = { at: Vec3; radius: number; pagodaScale: number; waterfall: boolean; pillar: boolean };

/** Các đảo lơ lửng và trụ đá phía sau tháp chính, đặt rải theo độ sâu để lớp xa nhỏ và mờ hơn lớp gần. */
export const SKY_ISLANDS: readonly IslandSpec[] = [
  { at: [60, 95, -210], radius: 17, pagodaScale: 0.45, waterfall: true, pillar: false },
  { at: [-140, 80, -230], radius: 22, pagodaScale: 0.55, waterfall: true, pillar: false },
  { at: [-30, 120, -320], radius: 28, pagodaScale: 0.7, waterfall: true, pillar: false },
  { at: [130, 110, -300], radius: 26, pagodaScale: 0.65, waterfall: true, pillar: false },
  { at: [55, 40, -170], radius: 11, pagodaScale: 0.34, waterfall: false, pillar: true },
  { at: [-130, 44, -170], radius: 12, pagodaScale: 0.38, waterfall: false, pillar: true },
  { at: [-20, 36, -250], radius: 13, pagodaScale: 0.46, waterfall: false, pillar: true },
];

const ISLAND_THICKNESS = 0.8;
const ISLAND_TOP = new Color("#4a6a92");
const ISLAND_STRATUM = new Color("#a3b0c0");
const ISLAND_MOSS = new Color("#3fae8a");
const ISLAND_MOSS_WARM = new Color("#8cbc58");
const ISLAND_BOTTOM = new Color("#0e1a30");
const ISLAND_EMISSIVE = new Color("#1d4468");
const STRATA = { period: 1.25, wobble: 3.2, depth: 0.7 } as const;
const DRIP = { reach: 0.2, floorNormal: -0.1, threshold: 0.42 } as const;
const WATERFALL = { width: 0.3, edge: 0.82, mistColor: [1.2, 1.6, 2.0], mistSize: 0.55 } as const;
const GLOW_WARM = [2.2, 0.85, 0.2] as const;
const WATER_TOP = 0.6;

function cellNoise(x: number, y: number, z: number): number {
  const raw = Math.sin(Math.floor(x * 0.9) * 127.1 + Math.floor(y * 0.7) * 311.7 + Math.floor(z * 0.9) * 74.7) * 43758.5453;
  return raw - Math.floor(raw);
}

function islandBody(spec: IslandSpec, rand: () => number): BufferGeometry {
  const depth = islandDepth(spec);
  const rock = new IcosahedronGeometry(1, 3);
  jitter(rock, rand, 0.24);
  const positions = rock.getAttribute("position");
  for (let index = 0; index < positions.count; index++) {
    const y = positions.getY(index);
    const taper = y < 0 ? taperAt(spec, y) : 1;
    positions.setXYZ(index, positions.getX(index) * spec.radius * taper, y < 0 ? y * depth : y * ISLAND_THICKNESS, positions.getZ(index) * spec.radius * taper);
  }
  return paint(rock, (x, y, z, normalY) => {
    const facet = 0.8 + 0.4 * cellNoise(x, y, z);
    const fade = y >= 0 ? 0 : Math.min(1, -y / (depth * 0.8));
    const band = 0.5 + 0.5 * Math.sin(y * STRATA.period + cellNoise(x * 0.4, 0, z * 0.4) * STRATA.wobble);
    const rock = ISLAND_TOP.clone().lerp(ISLAND_STRATUM, band * STRATA.depth).lerp(ISLAND_BOTTOM, fade);
    const drips = normalY > DRIP.floorNormal && y < 0 && -y < depth * DRIP.reach && cellNoise(x * 0.8, 3, z * 0.8) > DRIP.threshold ? 0.85 : 0;
    const lushness = Math.max(mossWeight(normalY) * (y >= -0.2 ? 1 : 0), drips);
    const moss = ISLAND_MOSS.clone().lerp(ISLAND_MOSS_WARM, cellNoise(x * 0.5, 1, z * 0.5));
    return rock.lerp(moss, lushness).multiplyScalar(facet * (y >= 0 ? 1 : rockTone(x, y, z)));
  });
}

function waterfallStrip(spec: IslandSpec, time: IUniform<number>, rand: () => number): Group {
  const drop = spec.at[1] - WATER_TOP;
  const material = new ShaderMaterial({ vertexShader: WATERFALL_VERTEX, fragmentShader: WATERFALL_FRAGMENT, uniforms: { uTime: time }, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
  const geometry = new PlaneGeometry(spec.radius * WATERFALL.width, drop);
  const group = new Group();
  group.name = "waterfall";
  const facing = rand() * Math.PI * 2;
  const reach = spec.radius * WATERFALL.edge;
  group.position.set(spec.at[0] + Math.cos(facing) * reach, spec.at[1] - drop / 2 - ISLAND_THICKNESS, spec.at[2] + Math.sin(facing) * reach);
  for (const turn of [0, Math.PI / 2]) {
    const sheet = new Mesh(geometry, material);
    sheet.rotation.y = turn + facing;
    sheet.frustumCulled = false;
    group.add(sheet);
  }
  return group;
}

function sprayGlow(spec: IslandSpec, facing: Vec3): GlowItem {
  return { position: [facing[0], WATER_TOP + 1.5, facing[2]], size: spec.radius * WATERFALL.mistSize, color: [...WATERFALL.mistColor] };
}

const FAR_PAGODA_KEY = "tien-canh-far-pagoda";

type FarPagodaTemplate = { root: Group; userData: Record<string, unknown>; dispose(): void };

/** Tháp xa dựng một lần cho mọi cõi Tiên cảnh: geometry, material, texture đánh dấu dùng chung nên bản nhân bản không dispose chúng. */
function sharedFarPagoda(): Group {
  return sharedAsset<FarPagodaTemplate>(FAR_PAGODA_KEY, () => {
    const root = createPagoda({ detail: "far" });
    const assets = collectTreeAssets([root]);
    assets.forEach(markShared);
    return { root, userData: {}, dispose: () => assets.forEach((asset) => asset.dispose()) };
  }).root;
}

/**
 * Đảo lơ lửng và trụ đá phía sau tháp chính: khối đá nhọn dần xuống, mặt rêu, tháp nhỏ nhân bản từ một tháp dùng chung giữa các cõi (dùng chung geometry),
 * thác nước rơi xuống hồ kèm hơi nước và quầng đèn ấm ở tháp.
 *
 * @param seed Hạt giống cho độ nhám đá và hướng thác.
 * @param time `uTime` dùng chung cho thác.
 */
export function createFloatingIslands(seed: number, time: IUniform<number>): Group {
  const rand = createRandom(seed + 909);
  const group = new Group();
  group.name = "sky-islands";
  const material = withMoonRim({ vertexColors: true, roughness: 0.92, metalness: 0.02, emissive: ISLAND_EMISSIVE, emissiveIntensity: 0.55 });
  const template = sharedFarPagoda();
  const glows: GlowItem[] = [];
  for (const spec of SKY_ISLANDS) {
    const island = new Mesh(islandBody(spec, rand), material);
    island.position.set(...spec.at);
    island.name = "sky-island";
    group.add(island);
    if (spec.pagodaScale > 0) {
      const tower = template.clone(true);
      tower.name = "sky-pagoda";
      tower.scale.setScalar(spec.pagodaScale);
      tower.position.set(spec.at[0], spec.at[1] + ISLAND_THICKNESS * 0.5, spec.at[2]);
      group.add(tower);
      glows.push({ position: [spec.at[0], spec.at[1] + 22 * spec.pagodaScale * 1.2, spec.at[2]], size: 40 * spec.pagodaScale, color: [...GLOW_WARM] });
    }
    if (spec.waterfall) {
      const fall = waterfallStrip(spec, time, rand);
      group.add(fall);
      glows.push(sprayGlow(spec, [fall.position.x, 0, fall.position.z]));
    }
  }
  group.add(createIslandDressing(SKY_ISLANDS, seed));
  if (glows.length > 0) group.add(createGlowSprites(glows, time));
  return group;
}

export type MistBand = { radius: number; baseY: number; height: number; color: string; opacity: number };

/** Các dải sương xen giữa các lớp núi (xa → gần) và một dải sát mặt hồ; lớp xa dày và sáng hơn. */
export const MIST_BANDS: readonly MistBand[] = [
  { radius: 330, baseY: -4, height: 70, color: "#3f9bb0", opacity: 0.2 },
  { radius: 268, baseY: -4, height: 48, color: "#2f7fa6", opacity: 0.18 },
  { radius: 205, baseY: -3, height: 32, color: "#2a6aa0", opacity: 0.16 },
  { radius: 130, baseY: -1, height: 18, color: "#3a8cb4", opacity: 0.12 },
];

/** Dải sương ngang quanh cảnh theo `MIST_BANDS`, chuyển động chậm; mỗi dải là ống hở trong suốt. */
export function createMistBands(time: IUniform<number>): Group {
  const group = new Group();
  group.name = "mist";
  MIST_BANDS.forEach((band, index) => {
    const material = new ShaderMaterial({
      vertexShader: MIST_VERTEX,
      fragmentShader: MIST_FRAGMENT,
      uniforms: { uTime: { value: 0 }, uColor: { value: new Color(band.color) }, uOpacity: { value: band.opacity } },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    });
    material.uniforms.uTime = time;
    const mesh = new Mesh(new CylinderGeometry(band.radius, band.radius, band.height, 96, 1, true), material);
    mesh.position.y = band.baseY + band.height / 2;
    mesh.frustumCulled = false;
    mesh.renderOrder = -5 + index;
    mesh.name = "mist-band";
    group.add(mesh);
  });
  return group;
}
