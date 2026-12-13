import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  Vector2,
  type IUniform,
  type WebGLRenderer,
} from "three";
import { createRandom } from "@/lib/scene3d/random";
import type { Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import type { RenderQuality } from "@/lib/scene3d/xianxia/quality";
import { disposeTrees } from "@/lib/scene3d/xianxia/realms/dispose-trees";
import { createGlowSprites } from "@/lib/scene3d/xianxia/realms/glow";
import { ISLAND_TOP_Y } from "@/lib/scene3d/xianxia/realms/scenery";
import { BLOSSOM_SPOTS, PAGODA_ORIGIN } from "@/lib/scene3d/xianxia/realms/tien-canh-layout";
import { AURORA_FRAGMENT, AURORA_VERTEX } from "@/lib/scene3d/xianxia/shaders/aurora.glsl";
import { STAR_FRAGMENT, STAR_VERTEX } from "@/lib/scene3d/xianxia/shaders/sky.glsl";

export const LANTERN_COUNT = 90;
export const PETAL_COUNT = 180;
export const STAR_COUNT = 2000;

type Box = { readonly min: Vec3; readonly max: Vec3 };

/** Hộp đèn lồng trời trôi lên rồi quay về đáy; mọi vị trí (kể cả lắc ngang) nằm trong hộp. */
export const LANTERN_BOX: Box = { min: [-240, 2, -320], max: [240, 130, -30] };
/** Hộp hoa đào rơi quanh đảo tháp; mọi vị trí (kể cả lắc ngang) nằm trong hộp. */
export const PETAL_BOX: Box = { min: [-70, ISLAND_TOP_Y, -90], max: [30, 13, -35] };

/** Một cụm đèn lồng trôi chung: tâm (x, z), bán kính, số đèn và cỡ (cụm gần to, cụm xa nhỏ mờ). */
export type LanternCluster = { center: readonly [number, number]; radius: number; share: number; scale: number };

/** Vài cụm đèn lồng thay vì rải đều: một cụm gần phía phải, các cụm xa dần phía sau tháp và hai bên. */
export const LANTERN_CLUSTERS: readonly LanternCluster[] = [
  { center: [40, -85], radius: 14, share: 6, scale: 1.7 },
  { center: [-70, -150], radius: 28, share: 18, scale: 1.4 },
  { center: [60, -190], radius: 30, share: 22, scale: 1.7 },
  { center: [-150, -230], radius: 34, share: 16, scale: 2.0 },
  { center: [140, -260], radius: 36, share: 16, scale: 2.2 },
  { center: [-10, -280], radius: 28, share: 12, scale: 2.4 },
];

const LANTERN_WIND = 22;
const LANTERN_SWAY = 4;
const LANTERN_RISE_SPEED = { min: 2.2, max: 3.8 };
const LANTERN_FADE = { in: 0.05, out: 0.14 };
const LANTERN_SIZE = { min: 0.9, max: 1.8 };
const LANTERN_BODY = { color: [2.5, 0.95, 0.24], radiusTop: 0.5, radiusBottom: 0.36, height: 1.1 } as const;
const LANTERN_HALO = { color: [2.2, 0.8, 0.18], size: 1.5 } as const;
const PETAL_SWAY = 2.5;
const PETAL_WIND = 16;
const PETAL_CROWN_REACH = 1.2;
const PETAL_FALL_SPEED = { min: 0.7, max: 1.6 };
const PETAL_SIZE = { min: 0.4, max: 0.7 };
const PETAL_PINK = new Color("#ff7fb2");
const PETAL_WHITE = new Color("#ffc4dc");
const PETAL_GLOW = 1.3;
const STAR_RADIUS = 400;
const STAR_MIN_ELEVATION = 0.05;
const STAR_SIZE = { min: 1.6, max: 5.5 };
const STAR_BRIGHTNESS = { min: 0.7, max: 2.6 };
const STAR_REFERENCE_HEIGHT = 1080;
const AURORA_RADIUS = 420;
const AURORA_HEIGHT = 230;
const AURORA_BASE_Y = 70;
const AURORA_ARC = 3.6;
const AURORA_STRENGTH = 0.9;
const AURORA_SEGMENTS = 160;
const AURORA_RENDER_ORDER = -8;
const SCRATCH_VECTOR = new Vector2();

/** Số hạt hiện = `round(base × density)`. */
export function visibleCount(base: number, particleDensity: number): number {
  return Math.round(base * particleDensity);
}

const LANE_STRIDE = 6;
type LaneColumn = { x: number; z: number; phase: number; speed: number; sway: number; size: number };

const LANE_FIELDS: readonly (keyof LaneColumn)[] = ["x", "z", "phase", "speed", "sway", "size"];

function lerp(min: number, max: number, amount: number): number {
  return min + (max - min) * amount;
}

function rowSeed(seed: number, index: number, salt: number): number {
  return Math.imul(seed + 1, 7919) + Math.imul(index + 1, 104729) + salt;
}

const CLUSTER_STRIDE = 37;

/** Chia đèn vào cụm theo số lượng `share`, xáo bằng bước nguyên tố cùng nhau với `LANTERN_COUNT` để bớt mật độ (cắt từ đuôi) vẫn giữ đủ mọi cụm. */
function clusterOf(index: number): number {
  const slot = (index * CLUSTER_STRIDE) % LANTERN_COUNT;
  let boundary = 0;
  for (const [id, cluster] of LANTERN_CLUSTERS.entries()) {
    boundary += cluster.share;
    if (slot < boundary) return id;
  }
  return LANTERN_CLUSTERS.length - 1;
}

/** Điểm xuất phát (x, z) của đèn lồng `index` và cụm chứa nó; thuần theo (seed, index). */
export function lanternAnchor(seed: number, index: number): { x: number; z: number; cluster: number } {
  const rand = createRandom(rowSeed(seed, index, 11));
  const cluster = clusterOf(index);
  const { center, radius } = LANTERN_CLUSTERS[cluster];
  const reach = radius * Math.sqrt(rand());
  const angle = rand() * Math.PI * 2;
  return { x: center[0] + Math.cos(angle) * reach, z: center[1] + Math.sin(angle) * reach, cluster };
}

/** Gốc rơi (x, z) của cánh hoa `index`: quanh tán một cây đào, cây chia đều theo chỉ số; thuần theo (seed, index). */
export function petalAnchor(seed: number, index: number): { x: number; z: number } {
  const rand = createRandom(rowSeed(seed, index, 23));
  const spot = BLOSSOM_SPOTS[index % BLOSSOM_SPOTS.length];
  const reach = spot.crown * PETAL_CROWN_REACH * Math.sqrt(rand());
  const angle = rand() * Math.PI * 2;
  return { x: PAGODA_ORIGIN[0] + spot.x + Math.cos(angle) * reach, z: PAGODA_ORIGIN[2] + spot.z + Math.sin(angle) * reach };
}

function lanternColumn(seed: number, index: number): LaneColumn {
  const rand = createRandom(rowSeed(seed, index, 12));
  const anchor = lanternAnchor(seed, index);
  return {
    x: anchor.x,
    z: anchor.z,
    phase: rand(),
    speed: lerp(LANTERN_RISE_SPEED.min, LANTERN_RISE_SPEED.max, rand()),
    sway: rand() * Math.PI * 2,
    size: lerp(LANTERN_SIZE.min, LANTERN_SIZE.max, rand()) * LANTERN_CLUSTERS[anchor.cluster].scale,
  };
}

function petalColumn(seed: number, index: number): LaneColumn {
  const rand = createRandom(rowSeed(seed, index, 24));
  const anchor = petalAnchor(seed, index);
  return {
    x: anchor.x,
    z: anchor.z,
    phase: rand(),
    speed: lerp(PETAL_FALL_SPEED.min, PETAL_FALL_SPEED.max, rand()),
    sway: rand() * Math.PI * 2,
    size: lerp(PETAL_SIZE.min, PETAL_SIZE.max, rand()),
  };
}

function writeColumn(table: Float32Array, index: number, column: LaneColumn): void {
  LANE_FIELDS.forEach((field, offset) => {
    table[index * LANE_STRIDE + offset] = column[field];
  });
}

function buildTable(count: number, column: (index: number) => LaneColumn): Float32Array {
  const table = new Float32Array(count * LANE_STRIDE);
  for (let index = 0; index < count; index++) writeColumn(table, index, column(index));
  return table;
}

/** Tiến độ 0..1 của một vòng trôi: 0 = đáy hộp, tăng đều theo t rồi quay về 0. */
function cycleOf(table: Float32Array, row: number, height: number, tSec: number): number {
  const turns = table[row + 2] + (tSec * table[row + 3]) / height;
  return turns - Math.floor(turns);
}

function writeLantern(table: Float32Array, index: number, tSec: number, out: Float32Array | number[]): number {
  const row = index * LANE_STRIDE;
  const height = LANTERN_BOX.max[1] - LANTERN_BOX.min[1];
  const cycle = cycleOf(table, row, height, tSec);
  const sway = table[row + 4];
  out[0] = table[row] + (cycle - 0.5) * LANTERN_WIND + Math.sin(tSec * 0.35 + sway) * LANTERN_SWAY;
  out[1] = LANTERN_BOX.min[1] + cycle * height;
  out[2] = table[row + 1] + Math.cos(tSec * 0.27 + sway) * LANTERN_SWAY;
  return cycle;
}

/** Vị trí đèn lồng thứ `index` ở thời điểm `tSec`: trôi lên đều rồi quay về đáy hộp `LANTERN_BOX`, lắc nhẹ hai bên; thuần theo (seed, index, t). */
export function lanternPosition(seed: number, index: number, tSec: number): Vec3 {
  const table = new Float32Array(LANE_STRIDE);
  writeColumn(table, 0, lanternColumn(seed, index));
  const out: Vec3 = [0, 0, 0];
  writeLantern(table, 0, tSec, out);
  return out;
}

function fadeOf(cycle: number): number {
  const rise = Math.min(1, cycle / LANTERN_FADE.in);
  const fall = Math.min(1, (1 - cycle) / LANTERN_FADE.out);
  return Math.max(0, Math.min(rise, fall));
}

/** Cực quang: cung rèm cao trên trời phía trước, ôm trọn tầm nhìn từ các trạm, dựng bằng ống hở và vẽ cộng màu. */
function createAurora(time: IUniform<number>): Mesh {
  const geometry = new CylinderGeometry(AURORA_RADIUS, AURORA_RADIUS, AURORA_HEIGHT, AURORA_SEGMENTS, 1, true, Math.PI - AURORA_ARC / 2, AURORA_ARC);
  geometry.translate(0, AURORA_BASE_Y + AURORA_HEIGHT / 2, 0);
  const material = new ShaderMaterial({
    vertexShader: AURORA_VERTEX,
    fragmentShader: AURORA_FRAGMENT,
    uniforms: { uTime: time, uStrength: { value: AURORA_STRENGTH } },
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
  });
  const aurora = new Mesh(geometry, material);
  aurora.name = "aurora";
  aurora.frustumCulled = false;
  aurora.renderOrder = AURORA_RENDER_ORDER;
  return aurora;
}

function createStars(seed: number, time: IUniform<number>): Points {
  const rand = createRandom(seed + 4242);
  const positions = new Float32Array(STAR_COUNT * 3);
  const traits = new Float32Array(STAR_COUNT * 3);
  for (let index = 0; index < STAR_COUNT; index++) {
    const elevation = lerp(STAR_MIN_ELEVATION, 1, rand());
    const azimuth = rand() * Math.PI * 2;
    const ring = Math.sqrt(1 - elevation * elevation);
    positions.set([Math.cos(azimuth) * ring * STAR_RADIUS, elevation * STAR_RADIUS, Math.sin(azimuth) * ring * STAR_RADIUS], index * 3);
    const rarity = Math.pow(rand(), 4);
    traits.set([lerp(STAR_SIZE.min, STAR_SIZE.max, rarity), rand(), lerp(STAR_BRIGHTNESS.min, STAR_BRIGHTNESS.max, rarity)], index * 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("aStar", new BufferAttribute(traits, 3));
  const pixelScale: IUniform<number> = { value: 1 };
  const material = new ShaderMaterial({
    vertexShader: STAR_VERTEX,
    fragmentShader: STAR_FRAGMENT,
    uniforms: { uTime: time, uPixelScale: pixelScale },
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const stars = new Points(geometry, material);
  stars.name = "stars";
  stars.frustumCulled = false;
  stars.renderOrder = AURORA_RENDER_ORDER - 1;
  stars.onBeforeRender = (renderer: WebGLRenderer) => {
    pixelScale.value = renderer.getDrawingBufferSize(SCRATCH_VECTOR).y / STAR_REFERENCE_HEIGHT;
  };
  return stars;
}

type LanternRig = { body: InstancedMesh; halo: InstancedMesh; table: Float32Array };

function createLanterns(seed: number, time: IUniform<number>): LanternRig {
  const geometry = new BufferGeometry().copy(new CylinderGeometry(LANTERN_BODY.radiusTop, LANTERN_BODY.radiusBottom, LANTERN_BODY.height, 8, 1));
  const material = new MeshBasicMaterial({ toneMapped: false });
  material.color.setRGB(...LANTERN_BODY.color);
  const body = new InstancedMesh(geometry, material, LANTERN_COUNT);
  body.name = "sky-lanterns";
  body.frustumCulled = false;
  const halo = createGlowSprites(Array.from({ length: LANTERN_COUNT }, () => ({ position: [0, 0, 0], size: LANTERN_HALO.size, color: [...LANTERN_HALO.color] })), time);
  halo.name = "sky-lantern-glow";
  return { body, halo, table: buildTable(LANTERN_COUNT, (index) => lanternColumn(seed, index)) };
}

type PetalRig = { mesh: InstancedMesh; table: Float32Array };

function createPetals(seed: number): PetalRig {
  const geometry = new PlaneGeometry(1, 0.68, 2, 1);
  const positions = geometry.getAttribute("position");
  for (let vertex = 0; vertex < positions.count; vertex++) positions.setZ(vertex, 0.12 * (1 - Math.abs(positions.getX(vertex) * 2)));
  geometry.computeVertexNormals();
  const material = new MeshBasicMaterial({ side: DoubleSide, toneMapped: true });
  material.color.setScalar(PETAL_GLOW);
  const mesh = new InstancedMesh(geometry, material, PETAL_COUNT);
  mesh.name = "petals";
  mesh.frustumCulled = false;
  const rand = createRandom(seed + 8181);
  const tint = new Color();
  for (let index = 0; index < PETAL_COUNT; index++) mesh.setColorAt(index, tint.copy(PETAL_PINK).lerp(PETAL_WHITE, rand() * rand()));
  return { mesh, table: buildTable(PETAL_COUNT, (index) => petalColumn(seed, index)) };
}

type Pose = { placer: Object3D; scratch: number[]; haloMatrix: Matrix4 };

function updateLanterns(rig: LanternRig, tSec: number, pose: Pose): void {
  const tints = rig.halo.geometry.getAttribute("aTint") as InstancedBufferAttribute;
  for (let index = 0; index < LANTERN_COUNT; index++) {
    const cycle = writeLantern(rig.table, index, tSec, pose.scratch);
    const fade = fadeOf(cycle);
    const size = rig.table[index * LANE_STRIDE + 5];
    pose.placer.position.set(pose.scratch[0], pose.scratch[1], pose.scratch[2]);
    pose.placer.scale.setScalar(size * fade);
    pose.placer.updateMatrix();
    rig.body.setMatrixAt(index, pose.placer.matrix);
    rig.halo.setMatrixAt(index, pose.haloMatrix.makeTranslation(pose.scratch[0], pose.scratch[1], pose.scratch[2]));
    tints.setXYZW(index, LANTERN_HALO.color[0] * fade, LANTERN_HALO.color[1] * fade, LANTERN_HALO.color[2] * fade, LANTERN_HALO.size * size);
  }
  rig.body.instanceMatrix.needsUpdate = true;
  rig.halo.instanceMatrix.needsUpdate = true;
  tints.needsUpdate = true;
}

function updatePetals(rig: PetalRig, tSec: number, placer: Object3D): void {
  const height = PETAL_BOX.max[1] - PETAL_BOX.min[1];
  for (let index = 0; index < PETAL_COUNT; index++) {
    const row = index * LANE_STRIDE;
    const cycle = cycleOf(rig.table, row, height, tSec);
    const sway = rig.table[row + 4];
    placer.position.set(
      rig.table[row] + cycle * PETAL_WIND + Math.sin(tSec * 0.5 + sway) * PETAL_SWAY,
      PETAL_BOX.max[1] - cycle * height,
      rig.table[row + 1] + Math.cos(tSec * 0.4 + sway * 1.7) * PETAL_SWAY,
    );
    placer.rotation.set(tSec * 1.3 + sway, tSec * 0.9 + sway * 2, tSec * 1.7);
    placer.scale.setScalar(rig.table[row + 5]);
    placer.updateMatrix();
    rig.mesh.setMatrixAt(index, placer.matrix);
  }
  rig.mesh.instanceMatrix.needsUpdate = true;
}

export type Atmosphere = {
  readonly group: Group;
  update(tSec: number): void;
  setQuality(q: RenderQuality): void;
  dispose(): void;
};

/**
 * Khí quyển Tiên cảnh: sao lớn nhấp nháy, cực quang lục–lam–tím, đèn lồng trời (thân + quầng) trôi lên theo `lanternPosition`
 * và hoa đào xoay rơi; mọi thứ là hàm thuần của `tSec`. Số đèn lồng/hoa/sao hiện theo `particleDensity`.
 *
 * @param opts.seed Hạt giống cho vị trí hạt; cùng seed, cùng t cho cùng khung.
 * @remarks `update` không cấp phát: dùng bộ đệm dựng sẵn. `dispose` huỷ mọi thứ trong `group`.
 */
export function createTienCanhAtmosphere(opts: { seed: number }): Atmosphere {
  const time: IUniform<number> = { value: 0 };
  const group = new Group();
  group.name = "tien-canh-atmosphere";
  const stars = createStars(opts.seed, time);
  const lanterns = createLanterns(opts.seed, time);
  const petals = createPetals(opts.seed);
  group.add(stars, createAurora(time), lanterns.body, lanterns.halo, petals.mesh);
  const pose: Pose = { placer: new Object3D(), scratch: [0, 0, 0], haloMatrix: new Matrix4() };
  const petalPlacer = new Object3D();
  const update = (tSec: number): void => {
    time.value = tSec;
    updateLanterns(lanterns, tSec, pose);
    updatePetals(petals, tSec, petalPlacer);
  };
  update(0);
  return {
    group,
    update,
    setQuality(q) {
      lanterns.body.count = visibleCount(LANTERN_COUNT, q.particleDensity);
      lanterns.halo.count = lanterns.body.count;
      petals.mesh.count = visibleCount(PETAL_COUNT, q.particleDensity);
      stars.geometry.setDrawRange(0, visibleCount(STAR_COUNT, q.particleDensity));
    },
    dispose() {
      disposeTrees([group]);
    },
  };
}
