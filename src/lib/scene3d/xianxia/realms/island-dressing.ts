import { BufferAttribute, BufferGeometry, Color, ConeGeometry, Group, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3, type MeshStandardMaterialParameters } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createRandom } from "@/lib/scene3d/random";
import type { IslandSpec } from "@/lib/scene3d/xianxia/realms/tien-canh-vista";

const GRASS = { perRadius: 1.4, minCount: 12, inner: 0.38, outer: 0.93, height: [0.9, 1.9], thickness: 0.8 } as const;
const VINES = { perRadius: 1.1, minCount: 8, length: [0.18, 0.55], radius: 0.16, rimInset: 0.96 } as const;
const SPIKES = { perIsland: 10, length: [0.16, 0.42], radius: [0.07, 0.13], height: [-0.78, -0.28] } as const;
const TREES = { perRadius: 0.32, minCount: 3, inner: 0.55, outer: 0.9, size: [0.09, 0.14], squash: 1.35, sink: 0.1, jitter: 0.8 } as const;
const CONE_SIDES = 5;
const TREE_TIERS = [{ radius: 1, height: 2, lift: 0 }, { radius: 0.7, height: 1.5, lift: 1.2 }] as const;
const GRASS_COLOR = "#2fb59a";
const TREE_FOLIAGE = new Color("#2f9a78");
const TREE_TIP = new Color("#7fd0a0");
const MOSS_FACING = { from: 0.35, to: 0.8 } as const;
const VINE_COLOR = "#2c7a5c";
const SPIKE_COLOR = "#2a3258";
const RIM_COLOR = new Color("#9fd8ff");
const RIM_POWER = 3.2;
const RIM_STRENGTH = 0.9;
const GRAIN = { across: 1.9, depth: 0.7, along: 0.07, base: 0.45, spread: 0.9 };

function hash(cell: number): number {
  const raw = Math.sin(cell * 127.1 + 311.7) * 43758.5453;
  return raw - Math.floor(raw);
}

function valueNoise(position: number): number {
  const cell = Math.floor(position);
  const local = position - cell;
  const eased = local * local * (3 - 2 * local);
  return hash(cell) * (1 - eased) + hash(cell + 1) * eased;
}

/** Phần rêu phủ lên mặt có pháp tuyến hướng lên `normalY` (-1..1): 0 ở mặt đứng và mặt dưới, 1 ở mặt gần nằm ngang hướng lên. */
export function mossWeight(normalY: number): number {
  const ratio = Math.min(1, Math.max(0, (normalY - MOSS_FACING.from) / (MOSS_FACING.to - MOSS_FACING.from)));
  return ratio * ratio * (3 - 2 * ratio);
}

/**
 * Độ sáng nền đá (~0.45–1.35) với vân dọc: đổi nhanh theo phương ngang (x, z), rất chậm theo độ cao y,
 * nên mặt vách có sọc đứng như đá trụ.
 */
export function rockTone(x: number, y: number, z: number): number {
  const stripe = valueNoise(x * GRAIN.across + z * GRAIN.depth + y * GRAIN.along);
  const fine = valueNoise(x * GRAIN.across * 3.1 + z * GRAIN.depth * 2.3);
  return GRAIN.base + GRAIN.spread * (0.75 * stripe + 0.25 * fine);
}

/** Thêm ánh viền (Fresnel) vào vật liệu đứng: sáng ở mép nhìn nghiêng, làm rõ khối đá trên nền trời. Mặc định xanh trăng; `rimColor` đổi màu (vd ánh nắng sớm) mà vẫn dùng chung chương trình shader. */
export function withMoonRim(parameters: MeshStandardMaterialParameters, rimColor: Color = RIM_COLOR): MeshStandardMaterial {
  const material = new MeshStandardMaterial(parameters);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = { value: rimColor };
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uRimColor;")
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n  float rimFacing = clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);\n  float rimSide = 1.0 - smoothstep(0.3, 0.75, inverseTransformDirection(normal, viewMatrix).y);\n  totalEmissiveRadiance += uRimColor * pow(1.0 - rimFacing, ${RIM_POWER.toFixed(1)}) * rimSide * ${RIM_STRENGTH.toFixed(2)};`);
  };
  material.customProgramCacheKey = () => "moon-rim";
  return material;
}

function tintedCone({ radius, height, lift, color }: { radius: number; height: number; lift: number; color: Color }): BufferGeometry {
  const cone = new ConeGeometry(radius, height, CONE_SIDES).translate(0, lift + height / 2, 0);
  const tinted = cone.toNonIndexed();
  cone.dispose();
  const count = tinted.getAttribute("position").count;
  const colors = new Float32Array(count * 3);
  for (let index = 0; index < count; index++) colors.set([color.r, color.g, color.b], index * 3);
  tinted.setAttribute("color", new BufferAttribute(colors, 3));
  tinted.deleteAttribute("uv");
  return tinted;
}

/** Cây thông nhỏ hai tầng tán (cao ~3 đơn vị, gốc ở y = 0), tầng trên nhạt hơn như đọt non. */
function treeGeometry(): BufferGeometry {
  const merged = mergeGeometries([TREE_FOLIAGE, TREE_TIP].map((color, tier) => tintedCone({ ...TREE_TIERS[tier], color })));
  if (!merged) throw new Error("Không gộp được cây nhỏ");
  return merged;
}

function tuftGeometry(): BufferGeometry {
  const blades = [[0, 0], [0.18, 0.06], [-0.14, 0.12]].map(([x, z]) => new ConeGeometry(0.1, 1, 4).translate(x, 0.5, z));
  const merged = mergeGeometries(blades);
  blades.forEach((blade) => blade.dispose());
  if (!merged) throw new Error("Không gộp được cụm cỏ");
  return merged;
}

type Placement = { position: Vector3; scale: Vector3 };

function instanced(geometry: BufferGeometry, material: MeshStandardMaterial, placements: readonly Placement[], name: string): InstancedMesh {
  const mesh = new InstancedMesh(geometry, material, placements.length);
  const matrix = new Matrix4();
  const still = new Quaternion();
  placements.forEach((placement, index) => mesh.setMatrixAt(index, matrix.compose(placement.position, still, placement.scale)));
  mesh.name = name;
  mesh.frustumCulled = false;
  return mesh;
}

const between = (range: readonly [number, number] | readonly number[], amount: number): number => range[0] + (range[1] - range[0]) * amount;

const PILLAR_ROOT_DEPTH = 10;
const PILLAR_WAIST = 0.55;
const ISLAND_TAPER_FLOOR = 0.16;
const FLOAT_DEPTH_RATIO = 1.1;

/** Độ sâu phần dưới mặt đảo: trụ đá cắm xuống hồ, đảo lơ lửng nhọn dần theo bán kính. */
export function islandDepth(spec: IslandSpec): number {
  return spec.pillar ? spec.at[1] + PILLAR_ROOT_DEPTH : spec.radius * FLOAT_DEPTH_RATIO;
}

/** Hệ số bán kính của đảo tại độ cao đơn vị `y` (≤ 0, phần dưới mặt): trụ thắt eo, đảo lơ lửng thu nhọn. */
export function taperAt(spec: IslandSpec, y: number): number {
  if (spec.pillar) return PILLAR_WAIST + (1 - PILLAR_WAIST) * y * y;
  return Math.max(ISLAND_TAPER_FLOOR, 1 + y * 0.84);
}

/** Hình chữ nhật loại trừ (toạ độ thế giới, mặt phẳng ngang): cây và cỏ không mọc trong đó (cây còn chừa thêm bán kính tán). */
export type KeepOutRect = { min: readonly [number, number]; max: readonly [number, number] };

/** Hộp loại trừ gắn với đảo thứ `island` của bộ đảo. */
export type KeepOutBox = KeepOutRect & { island: number };

/** Nguồn ngẫu nhiên riêng cho việc gieo lại điểm bị loại trừ, để các lớp khác không đổi khi có hộp loại trừ. */
type Reseed = { rand: () => number; boxes: readonly KeepOutBox[] };

const RESEED_ATTEMPTS = 24;
const RESEED_SEED_OFFSET = 7331;

function isKeptOut(boxes: readonly KeepOutBox[], x: number, z: number, margin: number): boolean {
  return boxes.some((box) => x >= box.min[0] - margin && x <= box.max[0] + margin && z >= box.min[1] - margin && z <= box.max[1] + margin);
}

function grassOn(spec: IslandSpec, rand: () => number, reseed: Reseed): Placement[] {
  const count = Math.max(GRASS.minCount, Math.round(spec.radius * GRASS.perRadius));
  const placements: Placement[] = [];
  for (let slot = 0; slot < count; slot += 1) {
    const angle = rand() * Math.PI * 2;
    const rhoDraw = Math.sqrt(rand());
    const height = between(GRASS.height, rand());
    const placed = placeClear({ spec, reseed, margin: 0, first: { angle, draw: rhoDraw }, rhoOf: (draw) => between([GRASS.inner, GRASS.outer], draw), drawAgain: () => Math.sqrt(reseed.rand()) });
    if (!placed) continue;
    const rise = GRASS.thickness * Math.sqrt(Math.max(0, 1 - placed.rho * placed.rho));
    placements.push({ position: new Vector3(spec.at[0] + Math.cos(placed.angle) * placed.rho * spec.radius, spec.at[1] + rise - 0.05, spec.at[2] + Math.sin(placed.angle) * placed.rho * spec.radius), scale: new Vector3(1, height, 1) });
  }
  return placements;
}

type PlaceRequest = {
  spec: IslandSpec;
  reseed: Reseed;
  margin: number;
  first: { angle: number; draw: number };
  rhoOf: (draw: number) => number;
  drawAgain: () => number;
};

/** Điểm (góc, bán kính tương đối) đầu tiên nếu nằm ngoài mọi hộp loại trừ của đảo; không thì gieo lại bán kính từ nguồn riêng, hết lượt thì bỏ (null). */
function placeClear(request: PlaceRequest): { angle: number; rho: number } | null {
  const { spec, reseed, margin, first } = request;
  const boxes = reseed.boxes;
  if (boxes.length === 0) return { angle: first.angle, rho: request.rhoOf(first.draw) };
  const fits = (rho: number): boolean => !isKeptOut(boxes, spec.at[0] + Math.cos(first.angle) * rho * spec.radius, spec.at[2] + Math.sin(first.angle) * rho * spec.radius, margin);
  let rho = request.rhoOf(first.draw);
  for (let attempt = 0; attempt < RESEED_ATTEMPTS; attempt += 1) {
    if (fits(rho)) return { angle: first.angle, rho };
    rho = request.rhoOf(request.drawAgain());
  }
  return null;
}

function treesOn(spec: IslandSpec, rand: () => number, reseed: Reseed): Placement[] {
  const count = Math.max(TREES.minCount, Math.round(spec.radius * TREES.perRadius));
  const placements: Placement[] = [];
  for (let slot = 0; slot < count; slot += 1) {
    const angle = ((slot + rand() * TREES.jitter) / count) * Math.PI * 2;
    const rhoDraw = rand();
    const size = spec.radius * between(TREES.size, rand());
    const placed = placeClear({ spec, reseed, margin: size, first: { angle, draw: rhoDraw }, rhoOf: (draw) => between([TREES.inner, TREES.outer], draw), drawAgain: reseed.rand });
    if (!placed) continue;
    const rise = GRASS.thickness * Math.sqrt(Math.max(0, 1 - placed.rho * placed.rho));
    placements.push({ position: new Vector3(spec.at[0] + Math.cos(placed.angle) * placed.rho * spec.radius, spec.at[1] + rise - TREES.sink, spec.at[2] + Math.sin(placed.angle) * placed.rho * spec.radius), scale: new Vector3(size, size * TREES.squash, size) });
  }
  return placements;
}

function vinesOn(spec: IslandSpec, rand: () => number): Placement[] {
  const count = Math.max(VINES.minCount, Math.round(spec.radius * VINES.perRadius));
  return Array.from({ length: count }, (_, slot) => {
    const angle = ((slot + rand() * 0.8) / count) * Math.PI * 2;
    const length = spec.radius * between(VINES.length, rand());
    return { position: new Vector3(spec.at[0] + Math.cos(angle) * spec.radius * VINES.rimInset, spec.at[1] - 0.2, spec.at[2] + Math.sin(angle) * spec.radius * VINES.rimInset), scale: new Vector3(1, length, 1) };
  });
}

function spikesUnder(spec: IslandSpec, rand: () => number): Placement[] {
  if (spec.pillar) return [];
  const depth = islandDepth(spec);
  return Array.from({ length: SPIKES.perIsland }, (_, slot) => {
    const angle = ((slot + rand() * 0.8) / SPIKES.perIsland) * Math.PI * 2;
    const rise = between(SPIKES.height, rand());
    const taper = taperAt(spec, rise) * Math.sqrt(1 - rise * rise);
    const radius = spec.radius * between(SPIKES.radius, rand());
    return {
      position: new Vector3(spec.at[0] + Math.cos(angle) * spec.radius * taper * 0.9, spec.at[1] + rise * depth, spec.at[2] + Math.sin(angle) * spec.radius * taper * 0.9),
      scale: new Vector3(radius * 10, spec.radius * between(SPIKES.length, rand()), radius * 10),
    };
  });
}

/**
 * Lớp phủ cho các đảo xa, mỗi lớp là một `InstancedMesh` cho mọi đảo: `island-grass` (cụm cỏ ngọc phát sáng nhẹ trên mặt), `island-trees` (thông nhỏ trên mặt),
 * `island-vines` (dây leo rủ từ mép) và `island-spikes` (măng đá nhọn ở đáy đảo lơ lửng).
 *
 * @param keepOut Hộp loại trừ cho cây và cỏ (vd chân một công trình); bỏ trống thì rải y hệt như trước, các lớp dây leo và gai không bao giờ đổi.
 */
export function createIslandDressing(specs: readonly IslandSpec[], seed: number, keepOut: readonly KeepOutBox[] = []): Group {
  const rand = createRandom(seed + 2024);
  const reseedRand = createRandom(seed + RESEED_SEED_OFFSET);
  const reseedFor = (index: number): Reseed => ({ rand: reseedRand, boxes: keepOut.filter((box) => box.island === index) });
  const group = new Group();
  group.name = "island-dressing";
  const hanging = (radius: number) => new ConeGeometry(radius, 1, 5).rotateX(Math.PI).translate(0, -0.5, 0);
  group.add(
    instanced(tuftGeometry(), new MeshStandardMaterial({ color: GRASS_COLOR, emissive: GRASS_COLOR, emissiveIntensity: 0.18, roughness: 0.8 }), specs.flatMap((spec, index) => grassOn(spec, rand, reseedFor(index))), "island-grass"),
    instanced(treeGeometry(), new MeshStandardMaterial({ vertexColors: true, emissive: TREE_FOLIAGE, emissiveIntensity: 0.22, roughness: 0.8 }), specs.flatMap((spec, index) => treesOn(spec, rand, reseedFor(index))), "island-trees"),
    instanced(hanging(VINES.radius), new MeshStandardMaterial({ color: VINE_COLOR, emissive: "#0c3a2c", emissiveIntensity: 0.4, roughness: 0.85 }), specs.flatMap((spec) => vinesOn(spec, rand)), "island-vines"),
    instanced(hanging(0.1), withMoonRim({ color: SPIKE_COLOR, roughness: 0.9 }), specs.flatMap((spec) => spikesUnder(spec, rand)), "island-spikes"),
  );
  return group;
}
