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
import { markShared, sharedAsset } from "@/lib/scene3d/xianxia/realms/shared-assets";
import { createRandom } from "@/lib/scene3d/random";
import type { Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import { createGlowSprites, type GlowItem } from "@/lib/scene3d/xianxia/realms/glow";
import { createPagoda } from "@/lib/scene3d/xianxia/realms/pagoda";
import { createIslandDressing, islandDepth, type KeepOutBox, type KeepOutRect, mossWeight, rockTone, taperAt, withMoonRim } from "@/lib/scene3d/xianxia/realms/island-dressing";
import { jitter, paint } from "@/lib/scene3d/xianxia/realms/scenery";
import { MIST_FRAGMENT, MIST_VERTEX } from "@/lib/scene3d/xianxia/shaders/mist.glsl";
import { WATERFALL_FRAGMENT, WATERFALL_VERTEX } from "@/lib/scene3d/xianxia/shaders/waterfall.glsl";

/** Quầng bụi chân thác: cao độ `y`, cỡ theo tỉ lệ bán kính đảo `size`, hệ số độ sáng `strength` (1 = màu mặc định). */
export type MistSpec = { y: number; size: number; strength: number };

/**
 * Một đảo xa: tâm mặt đảo, bán kính, tỉ lệ tháp (0 = không tháp), có thác không, và là trụ đá mọc từ hồ (thay vì lơ lửng).
 * `facing` (rad quanh trục đứng) cố định phía thác; bỏ trống thì lấy ngẫu nhiên theo seed.
 * `mist` chỉnh quầng bụi chân thác (bỏ trống: sát mặt nước, cỡ và độ sáng mặc định). `keepOut` là chỗ cây và cỏ không mọc (vd chân công trình trên đảo).
 */
export type IslandSpec = { at: Vec3; radius: number; pagodaScale: number; waterfall: boolean; pillar: boolean; facing?: number; mist?: MistSpec; keepOut?: KeepOutRect };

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
const MIST_LIFT = 1.5;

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

function waterfallEdge(spec: IslandSpec, facing: number): [number, number] {
  const reach = spec.radius * WATERFALL.edge;
  return [spec.at[0] + Math.cos(facing) * reach, spec.at[2] + Math.sin(facing) * reach];
}

/** Toạ độ ngang (x, z) chân thác của đảo `spec` có `facing` cố định: điểm ở mép đảo theo hướng thác. */
export function waterfallAnchor(spec: IslandSpec & { facing: number }): [number, number] {
  return waterfallEdge(spec, spec.facing);
}

function waterfallStrip(spec: IslandSpec, time: IUniform<number>, facing: number, waterTopY: number): Group {
  const drop = spec.at[1] - waterTopY;
  const material = new ShaderMaterial({ vertexShader: WATERFALL_VERTEX, fragmentShader: WATERFALL_FRAGMENT, uniforms: { uTime: time }, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
  const geometry = new PlaneGeometry(spec.radius * WATERFALL.width, drop);
  const group = new Group();
  group.name = "waterfall";
  const [edgeX, edgeZ] = waterfallEdge(spec, facing);
  group.position.set(edgeX, spec.at[1] - drop / 2 - ISLAND_THICKNESS, edgeZ);
  for (const turn of [0, Math.PI / 2]) {
    const sheet = new Mesh(geometry, material);
    sheet.rotation.y = turn + facing;
    sheet.frustumCulled = false;
    group.add(sheet);
  }
  return group;
}

function sprayGlow(spec: IslandSpec, facing: Vec3, waterTopY: number): GlowItem {
  const mist = spec.mist ?? { y: waterTopY + MIST_LIFT, size: WATERFALL.mistSize, strength: 1 };
  return { position: [facing[0], mist.y, facing[2]], size: spec.radius * mist.size, color: WATERFALL.mistColor.map((channel) => channel * mist.strength) as unknown as Vec3 };
}

function keepOutBoxes(specs: readonly IslandSpec[]): KeepOutBox[] {
  return specs.flatMap((spec, island) => (spec.keepOut ? [{ island, min: spec.keepOut.min, max: spec.keepOut.max }] : []));
}

/** Thân đá của từng đảo và hướng thác (theo thứ tự `specs`), thuần theo seed nên dùng chung giữa các lần dựng cõi. */
type IslandPlan = { bodies: BufferGeometry[]; facings: number[]; userData: Record<string, unknown>; dispose(): void };

/** Phía thác của đảo: cố định theo `spec.facing`, không thì ngẫu nhiên theo seed (đảo không thác lấy 0, không tiêu hao số ngẫu nhiên). */
function facingOf(spec: IslandSpec, rand: () => number): number {
  if (spec.facing !== undefined) return spec.facing;
  return spec.waterfall ? rand() * Math.PI * 2 : 0;
}

/** Khoá cache của kế hoạch thân đảo: bộ đảo mặc định giữ khoá cũ, bộ khác gắn thêm đặc tả của chính nó. */
function planKey(seed: number, specs: readonly IslandSpec[]): string {
  if (specs === SKY_ISLANDS) return `sky-islands-plan:${seed}`;
  return `sky-islands-plan:${seed}:${JSON.stringify(specs)}`;
}

function islandPlan(seed: number, specs: readonly IslandSpec[]): IslandPlan {
  const rand = createRandom(seed + 909);
  const bodies: BufferGeometry[] = [];
  const facings: number[] = [];
  for (const spec of specs) {
    bodies.push(markShared(islandBody(spec, rand)));
    facings.push(facingOf(spec, rand));
  }
  return { bodies, facings, userData: {}, dispose: () => bodies.forEach((body) => body.dispose()) };
}

/**
 * Đảo lơ lửng và trụ đá phía sau tháp chính: khối đá nhọn dần xuống, mặt rêu, tháp nhỏ nhân bản từ một tháp (dùng chung geometry),
 * thác nước rơi xuống hồ kèm hơi nước và quầng đèn ấm ở tháp.
 *
 * @param seed Hạt giống cho độ nhám đá và hướng thác.
 * @param time `uTime` dùng chung cho thác.
 * @param specs Bộ đảo; mặc định `SKY_ISLANDS` của Tiên cảnh.
 * @param waterTopY Cao độ mặt nước (hồ hoặc biển mây) nơi thác đổ xuống và hơi nước toả ra.
 */
export function createFloatingIslands(seed: number, time: IUniform<number>, specs: readonly IslandSpec[] = SKY_ISLANDS, waterTopY: number = WATER_TOP): Group {
  const plan = sharedAsset(planKey(seed, specs), () => islandPlan(seed, specs));
  const group = new Group();
  group.name = "sky-islands";
  const material = withMoonRim({ vertexColors: true, roughness: 0.92, metalness: 0.02, emissive: ISLAND_EMISSIVE, emissiveIntensity: 0.55 });
  const template = createPagoda({ detail: "far" });
  const glows: GlowItem[] = [];
  for (const [index, spec] of specs.entries()) {
    const island = new Mesh(plan.bodies[index], material);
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
      const fall = waterfallStrip(spec, time, plan.facings[index], waterTopY);
      group.add(fall);
      glows.push(sprayGlow(spec, [fall.position.x, 0, fall.position.z], waterTopY));
    }
  }
  group.add(createIslandDressing(specs, seed, keepOutBoxes(specs)));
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
