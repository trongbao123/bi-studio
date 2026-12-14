import {
  AdditiveBlending,
  Color,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  MathUtils,
  Matrix4,
  PlaneGeometry,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector2,
  Vector3,
  type IUniform,
} from "three";
import { createRandom } from "@/lib/scene3d/random";
import { flightPoint, type FlightPath, type Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import { DAY_BIEN_LIGHT_DIRECTION, LIGHT_FALLOFF, SURFACE_Y } from "@/lib/scene3d/xianxia/realms/day-bien-layout";
import { disposeTrees } from "@/lib/scene3d/xianxia/realms/dispose-trees";
import { markParticles, visibleCount, type Atmosphere, type Box } from "@/lib/scene3d/xianxia/realms/particles";
import { BUBBLE_MOTION, createDriftTable, PLANKTON_MOTION, type DriftMotion, type DriftTable } from "@/lib/scene3d/xianxia/realms/drift-table";
import { fishGeometry, jellyGeometry } from "@/lib/scene3d/xianxia/realms/sea-life-geometry";
import { glslFloat } from "@/lib/scene3d/xianxia/shaders/underwater.glsl";
import { BUBBLE_FRAGMENT, BUBBLE_VERTEX, FISH_FRAGMENT, FISH_VERTEX, JELLY_FRAGMENT, JELLY_VERTEX } from "@/lib/scene3d/xianxia/shaders/sea-life.glsl";

export { BUBBLE_MOTION, createDriftTable, PLANKTON_MOTION, type DriftMotion, type DriftTable };

export const FISH_SCHOOLS = 3;
export const FISH_PER_SCHOOL = 300;
export const JELLYFISH_COUNT = 36;
export const BUBBLE_COUNT = 200;
export const PLANKTON_COUNT = 1500;
/** Độ trễ lớn nhất (giây) của một con so với đầu đàn: con càng trễ càng bám đuôi quỹ đạo của đàn. */
export const SCHOOL_LAG_SEC = 0.9;

/** Một đàn cá: quỹ đạo của đầu đàn, số con, bán kính elipxoit (dọc hướng bơi, đứng, ngang) mà đàn trải ra, hạt giống. */
export type FishSchool = { path: FlightPath; count: number; spread: Vec3; seed: number };

export const DAY_BIEN_SCHOOLS: readonly FishSchool[] = [
  { path: { center: [-8, 14, -34], radius: [26, 4, 14], speed: 5.5, seed: 3 }, count: FISH_PER_SCHOOL, spread: [13, 5.5, 6], seed: 101 },
  { path: { center: [8, 24, -46], radius: [20, 5, 12], speed: -4.6, seed: 8 }, count: FISH_PER_SCHOOL, spread: [13, 5.5, 6], seed: 202 },
  { path: { center: [-16, 10, -22], radius: [14, 3, 8], speed: 4.2, seed: 13 }, count: FISH_PER_SCHOOL, spread: [12, 5, 5.5], seed: 303 },
];

/** Hộp sứa trôi: mọi vị trí (kể cả nhấp nhô và trôi ngang) nằm trong hộp. */
export const JELLY_BOX: Box = { min: [-34, 10, -62], max: [30, 36, -6] };
/** Hộp bong bóng nổi lên từ đáy và biến mất ở mặt nước; mọi vị trí (kể cả lắc ngang) nằm trong hộp. */
export const BUBBLE_BOX: Box = { min: [-26, 1, -64], max: [26, 39, 8] };
/** Hộp phù du lơ lửng quanh vùng nhìn thấy. */
export const PLANKTON_BOX: Box = { min: [-40, 2, -80], max: [32, 38, 14] };

const FISH_TOTAL = FISH_SCHOOLS * FISH_PER_SCHOOL;
const LAG_LEVELS = 12;
const HEADING_STEP_SEC = 0.02;
const TANGENT_STEP_SEC = 0.02;
const CELL_SEPARATION = 1.2;
const CELL_JITTER = 0.5;
const WOBBLE = { amplitude: 0.3, waveNumber: 0.5, rate: 3.2, rateJitter: 0.02, phaseJitter: 0.15 } as const;
const FISH_SIZE = { base: 0.95, jitter: 0.4 } as const;
const FISH_BEAT = 9;
const FISH_SWING = 0.16;
const WARM_SHARE = 0.22;
const FRAME_FLOATS = 12;
const FRAME_SLOTS = 2;
const TWO_PI = Math.PI * 2;
const WORLD_UP: Vec3 = [0, 1, 0];
const INSTANCE_FLOATS = 16;

/** Bảng dữ liệu theo từng con của một đàn, tính MỘT lần lúc dựng; `frames`/`stamp` là bộ nhớ đệm tư thế đầu đàn theo mức trễ (xoá đi tính lại được, không đổi kết quả). */
export type SchoolTable = {
  readonly school: FishSchool;
  readonly offsets: Float32Array;
  readonly lags: Float32Array;
  readonly phases: Float32Array;
  readonly rates: Float32Array;
  readonly frames: Float64Array;
  readonly stamp: Float64Array;
};

/** Tư thế một con: vị trí thế giới và hướng bơi (vector đơn vị). */
export type FishPose = { position: Vec3; heading: Vec3 };

const lagOfLevel = (level: number): number => (SCHOOL_LAG_SEC * level) / (LAG_LEVELS - 1);
const levelOfLag = (lag: number): number => Math.round((lag / SCHOOL_LAG_SEC) * (LAG_LEVELS - 1));

type Placement = { offset: Vec3; lag: number; cell: Vec3 };

const isInsideEllipsoid = (point: Vec3, radii: Vec3): boolean => (point[0] / radii[0]) ** 2 + (point[1] / radii[1]) ** 2 + (point[2] / radii[2]) ** 2 <= 1;

/** Mức trễ theo vị trí dọc `cellX` trong [`from`, `to`]: không giảm theo x, nên khoảng cách sau khi cộng phần trễ không bao giờ nhỏ hơn khoảng cách trong hệ khung bầy. */
function lagAt(cellX: number, from: number, to: number): number {
  const ratio = Math.min(1, Math.max(0, (cellX - from) / (to - from)));
  return lagOfLevel(Math.min(LAG_LEVELS - 1, Math.floor(ratio * LAG_LEVELS)));
}

/**
 * Các ô của đàn: lưới đều bước `CELL_SEPARATION` rung nhẹ trong hệ khung bầy; mỗi ô có độ trễ theo x (không giảm) và độ lệch gốc
 * = vị trí ô cộng phần trễ dọc đường bay. Chỉ giữ ô có lệch gốc nằm trong elipxoit `spread`.
 */
function schoolPlacements(school: FishSchool, rand: () => number): Placement[] {
  const [radiusX, radiusY, radiusZ] = school.spread;
  const lagShift = Math.abs(school.path.speed) * SCHOOL_LAG_SEC;
  const [from, to] = [-radiusX, radiusX - lagShift];
  const placements: Placement[] = [];
  const reach = (radius: number): number => Math.floor(radius / CELL_SEPARATION);
  for (let ix = reach(from) - 1; ix <= reach(to) + 1; ix += 1) {
    for (let iy = -reach(radiusY); iy <= reach(radiusY); iy += 1) {
      for (let iz = -reach(radiusZ); iz <= reach(radiusZ); iz += 1) {
        const cell: Vec3 = [(ix + (rand() - 0.5) * CELL_JITTER) * CELL_SEPARATION, (iy + (rand() - 0.5) * CELL_JITTER) * CELL_SEPARATION, (iz + (rand() - 0.5) * CELL_JITTER) * CELL_SEPARATION];
        const lag = Math.fround(lagAt(cell[0], from, to));
        const offset: Vec3 = [cell[0] + Math.abs(school.path.speed) * lag, cell[1], cell[2]];
        if (cell[0] >= from && cell[0] <= to && isInsideEllipsoid(offset, school.spread)) placements.push({ offset, lag, cell });
      }
    }
  }
  return placements;
}

/** Chọn ngẫu nhiên (có seed) `count` phần tử từ `placements` bằng xáo từng phần. */
function pickPlacements(placements: Placement[], count: number, rand: () => number): Placement[] {
  for (let index = 0; index < Math.min(count, placements.length); index += 1) {
    const swap = index + Math.floor(rand() * (placements.length - index));
    [placements[index], placements[swap]] = [placements[swap], placements[index]];
  }
  return placements.slice(0, count);
}

/**
 * Bảng lệch/trễ/pha/nhịp cho từng con của đàn, tính một lần lúc dựng: lệch nằm trong elipxoit `spread`, hai con không bao giờ gần hơn
 * `CELL_SEPARATION − CELL_JITTER` trong hệ khung bầy (vị trí sau khi tính độ trễ). Pha vẫy gắn với vị trí nên các con gần nhau vẫy cùng nhịp
 * như một làn sóng chạy qua đàn.
 *
 * @throws Error khi elipxoit `spread` quá nhỏ để chứa `school.count` con.
 */
export function createSchoolTable(school: FishSchool): SchoolTable {
  const rand = createRandom(school.seed);
  const chosen = pickPlacements(schoolPlacements(school, rand), school.count, rand);
  if (chosen.length < school.count) throw new Error(`Đàn cá không đủ chỗ: ${chosen.length}/${school.count} con trong elipxoit ${school.spread.join("×")}`);
  const table: SchoolTable = {
    school,
    offsets: new Float32Array(school.count * 3),
    lags: new Float32Array(school.count),
    phases: new Float32Array(school.count),
    rates: new Float32Array(school.count),
    frames: new Float64Array(LAG_LEVELS * FRAME_SLOTS * FRAME_FLOATS),
    stamp: new Float64Array([Number.NaN]),
  };
  chosen.forEach((placement, index) => {
    table.offsets.set(placement.offset, index * 3);
    table.lags[index] = placement.lag;
    const wave = WOBBLE.waveNumber * (placement.cell[0] + placement.cell[1] + placement.cell[2]);
    table.phases[index] = wave + (rand() - 0.5) * 2 * WOBBLE.phaseJitter;
    table.rates[index] = WOBBLE.rate + (rand() - 0.5) * 2 * WOBBLE.rateJitter;
  });
  return table;
}

/** Tư thế dựng sẵn để truyền làm `out` cho `fishPose`. */
export function createFishPose(): FishPose {
  return { position: [0, 0, 0], heading: [0, 0, 1] };
}

function writeFrame(frames: Float64Array, at: number, path: FlightPath, tSec: number): void {
  const here = flightPoint(path, tSec);
  const ahead = flightPoint(path, tSec + TANGENT_STEP_SEC);
  const [forwardX, forwardY, forwardZ] = [ahead[0] - here[0], ahead[1] - here[1], ahead[2] - here[2]];
  const forwardLength = Math.hypot(forwardX, forwardY, forwardZ) || 1;
  const [fx, fy, fz] = [forwardX / forwardLength, forwardY / forwardLength, forwardZ / forwardLength];
  const [sideX, sideZ] = [fy * 0 - fz * WORLD_UP[1], fx * WORLD_UP[1]];
  const sideLength = Math.hypot(sideX, sideZ) || 1;
  const [sx, sz] = [sideX / sideLength, sideZ / sideLength];
  const [ux, uy, uz] = [-sz * fy, sz * fx - sx * fz, sx * fy];
  frames.set([here[0], here[1], here[2], fx, fy, fz, ux, uy, uz, sx, 0, sz], at);
}

function refreshFrames(table: SchoolTable, tSec: number): void {
  if (table.stamp[0] === tSec) return;
  for (let level = 0; level < LAG_LEVELS; level += 1) {
    for (let slot = 0; slot < FRAME_SLOTS; slot += 1) {
      writeFrame(table.frames, (level * FRAME_SLOTS + slot) * FRAME_FLOATS, table.school.path, tSec + slot * HEADING_STEP_SEC - lagOfLevel(level));
    }
  }
  table.stamp[0] = tSec;
}

const placedScratch: Vec3 = [0, 0, 0];

/** Vị trí con `index` tại khung đã tính (slot 0 = t, 1 = t + bước), ghi vào `placedScratch`. */
function placeFish(table: SchoolTable, index: number, slot: number, tSec: number): void {
  const { frames, offsets } = table;
  const at = (levelOfLag(table.lags[index]) * FRAME_SLOTS + slot) * FRAME_FLOATS;
  const forwardOffset = offsets[index * 3];
  const upOffset = offsets[index * 3 + 1] + WOBBLE.amplitude * Math.sin(table.rates[index] * tSec + table.phases[index]);
  const sideOffset = offsets[index * 3 + 2];
  for (let axis = 0; axis < 3; axis += 1) {
    placedScratch[axis] = frames[at + axis] + frames[at + 3 + axis] * forwardOffset + frames[at + 6 + axis] * upOffset + frames[at + 9 + axis] * sideOffset;
  }
}

/**
 * Tư thế con `index` của đàn tại `tSec` (tuyệt đối): bám `flightPoint(path, t − lag)` cộng lệch xoay theo khung tiếp tuyến và lắc dọc;
 * hướng bơi là vi phân số của chính vị trí đó. Ghi vào `out` và trả lại chính `out`, không cấp phát.
 */
export function fishPose(table: SchoolTable, index: number, tSec: number, out: FishPose): FishPose {
  refreshFrames(table, tSec);
  placeFish(table, index, 0, tSec);
  out.position[0] = placedScratch[0];
  out.position[1] = placedScratch[1];
  out.position[2] = placedScratch[2];
  placeFish(table, index, 1, tSec + HEADING_STEP_SEC);
  const stepX = placedScratch[0] - out.position[0];
  const stepY = placedScratch[1] - out.position[1];
  const stepZ = placedScratch[2] - out.position[2];
  const length = Math.hypot(stepX, stepY, stepZ) || 1;
  out.heading[0] = stepX / length;
  out.heading[1] = stepY / length;
  out.heading[2] = stepZ / length;
  return out;
}

const JELLY = { period: { min: 2.5, max: 4 }, bob: 1.2, drift: 1, size: { min: 1.8, max: 3.6 }, driftRate: { x: 0.21, z: 0.17 } } as const;
const JELLY_MARGIN = JELLY.bob + JELLY.drift;

/** Bảng neo/pha/chu kỳ của sứa, tính một lần: `anchors` (x, y, z mỗi con), `phases` theo vòng (0..1), `periods` giây. */
export type JellyTable = { readonly anchors: Float32Array; readonly phases: Float32Array; readonly periods: Float32Array };

/** Tư thế sứa: vị trí thế giới và nhịp co bóp `pulse` ∈ [0, 1] (1 = co hết). */
export type JellyPose = { position: Vec3; pulse: number };

export function createJellyTable(seed: number): JellyTable {
  const rand = createRandom(seed + 9091);
  const table: JellyTable = { anchors: new Float32Array(JELLYFISH_COUNT * 3), phases: new Float32Array(JELLYFISH_COUNT), periods: new Float32Array(JELLYFISH_COUNT) };
  for (let index = 0; index < JELLYFISH_COUNT; index += 1) {
    for (let axis = 0; axis < 3; axis += 1) table.anchors[index * 3 + axis] = MathUtils.lerp(JELLY_BOX.min[axis] + JELLY_MARGIN, JELLY_BOX.max[axis] - JELLY_MARGIN, rand());
    table.phases[index] = rand();
    table.periods[index] = MathUtils.lerp(JELLY.period.min, JELLY.period.max, rand());
  }
  return table;
}

/** Tư thế sứa `index` tại `tSec`: nhấp nhô theo nhịp co bóp quanh neo, trôi ngang chậm; `pulse` cùng công thức với `JELLY_VERTEX`. */
export function jellyPose(table: JellyTable, index: number, tSec: number, out: JellyPose): JellyPose {
  const turn = tSec / table.periods[index] + table.phases[index];
  const pulse = 0.5 + 0.5 * Math.sin(TWO_PI * turn);
  out.position[0] = table.anchors[index * 3] + JELLY.drift * Math.sin(JELLY.driftRate.x * tSec + table.phases[index] * TWO_PI);
  out.position[1] = table.anchors[index * 3 + 1] + JELLY.bob * Math.sin(TWO_PI * turn - Math.PI / 2);
  out.position[2] = table.anchors[index * 3 + 2] + JELLY.drift * Math.cos(JELLY.driftRate.z * tSec + table.phases[index] * 2 * TWO_PI);
  out.pulse = pulse;
  return out;
}

/** Vị trí bong bóng `index` tại `tSec`: song sinh CPU của `BUBBLE_VERTEX` (cùng hằng số lắc, nổi rồi quay về đáy `BUBBLE_BOX`), chỉ dùng trong test. */
export function bubblePosition(table: DriftTable, index: number, tSec: number, out: Vec3): Vec3 {
  const height = BUBBLE_BOX.max[1] - BUBBLE_BOX.min[1];
  const raw = table.starts[index * 3 + 1] - BUBBLE_BOX.min[1] + table.speeds[index] * tSec;
  const turn = table.phases[index] * TWO_PI;
  out[0] = table.starts[index * 3] + BUBBLE_MOTION.sway * Math.sin(tSec * 0.9 + turn);
  out[1] = BUBBLE_BOX.min[1] + (raw - height * Math.floor(raw / height));
  out[2] = table.starts[index * 3 + 2] + BUBBLE_MOTION.sway * Math.cos(tSec * 0.7 + turn);
  return out;
}

const fogUniforms = (): Record<string, IUniform> => UniformsUtils.merge([UniformsLib.fog]);
const FISH_COLORS = { back: [0.05, 0.3, 0.38], belly: [0.62, 0.9, 0.95], warm: [1.0, 0.72, 0.18] } as const;
const JELLY_COLORS = { cyan: [0.25, 1.0, 1.3], gold: [1.5, 1.0, 0.3], glow: 0.95 } as const;
const BUBBLE_STYLE = { color: [0.7, 1.0, 1.1], size: [0.08, 0.19], ring: 1 } as const;
const PLANKTON_STYLE = { color: [0.55, 1.0, 0.95], size: [0.07, 0.16], ring: 0 } as const;
const JELLY_SQUEEZE = 0.22;
const JELLY_STRETCH = 0.16;
const RENDER_ORDER = { jelly: 4, drift: 5 } as const;

type FishRig = { mesh: InstancedMesh; tables: readonly SchoolTable[]; pose: FishPose; scale: Float32Array };

function createFish(seed: number, time: IUniform<number>): FishRig {
  const tables = DAY_BIEN_SCHOOLS.map((school) => createSchoolTable({ ...school, seed: school.seed + seed }));
  const geometry = fishGeometry();
  const traits = new Float32Array(FISH_TOTAL * 2);
  const scale = new Float32Array(FISH_TOTAL);
  const rand = createRandom(seed + 515);
  for (let slot = 0; slot < FISH_TOTAL; slot += 1) {
    const table = tables[slot % FISH_SCHOOLS];
    const index = Math.floor(slot / FISH_SCHOOLS);
    traits[slot * 2] = (table.phases[index] / TWO_PI) % 1;
    traits[slot * 2 + 1] = rand() < WARM_SHARE ? 0.9 : rand() * 0.7;
    scale[slot] = FISH_SIZE.base + (rand() - 0.5) * FISH_SIZE.jitter;
  }
  geometry.setAttribute("aFish", new InstancedBufferAttribute(traits, 2));
  const material = new ShaderMaterial({
    vertexShader: FISH_VERTEX,
    fragmentShader: FISH_FRAGMENT,
    uniforms: {
      ...fogUniforms(),
      uTime: time,
      uLightDir: { value: new Vector3(...DAY_BIEN_LIGHT_DIRECTION) },
      uBackColor: { value: new Vector3(...FISH_COLORS.back) },
      uBellyColor: { value: new Vector3(...FISH_COLORS.belly) },
      uWarmColor: { value: new Vector3(...FISH_COLORS.warm) },
    },
    defines: { FISH_BEAT: glslFloat(FISH_BEAT), FISH_SWING: glslFloat(FISH_SWING), SURFACE_Y: glslFloat(SURFACE_Y), LIGHT_FALLOFF: glslFloat(LIGHT_FALLOFF) },
    side: DoubleSide,
    fog: true,
  });
  const mesh = markParticles(new InstancedMesh(geometry, material, FISH_TOTAL), FISH_TOTAL);
  mesh.name = "fish";
  mesh.frustumCulled = false;
  return { mesh, tables, pose: createFishPose(), scale };
}

/** Ghi ma trận instance của con `slot` (cột x = hướng bơi, y = lên, z = ngang, nhân cỡ) vào mảng instance. */
function writeFishMatrix(array: Float32Array, slot: number, pose: FishPose, size: number): void {
  const fx = pose.heading[0];
  const fy = pose.heading[1];
  const fz = pose.heading[2];
  const sideLength = Math.hypot(fz, fx) || 1;
  const sx = -fz / sideLength;
  const sz = fx / sideLength;
  const at = slot * INSTANCE_FLOATS;
  array[at] = fx * size;
  array[at + 1] = fy * size;
  array[at + 2] = fz * size;
  array[at + 3] = 0;
  array[at + 4] = -sz * fy * size;
  array[at + 5] = (sz * fx - sx * fz) * size;
  array[at + 6] = sx * fy * size;
  array[at + 7] = 0;
  array[at + 8] = sx * size;
  array[at + 9] = 0;
  array[at + 10] = sz * size;
  array[at + 11] = 0;
  array[at + 12] = pose.position[0];
  array[at + 13] = pose.position[1];
  array[at + 14] = pose.position[2];
  array[at + 15] = 1;
}

function updateFish(rig: FishRig, tSec: number): void {
  const array = rig.mesh.instanceMatrix.array as Float32Array;
  for (let slot = 0; slot < rig.mesh.count; slot += 1) {
    fishPose(rig.tables[slot % FISH_SCHOOLS], Math.floor(slot / FISH_SCHOOLS), tSec, rig.pose);
    writeFishMatrix(array, slot, rig.pose, rig.scale[slot]);
  }
  rig.mesh.instanceMatrix.needsUpdate = true;
}

type JellyRig = { mesh: InstancedMesh; table: JellyTable; pose: JellyPose; matrix: Matrix4; size: Float32Array };

function createJellies(seed: number, time: IUniform<number>): JellyRig {
  const table = createJellyTable(seed);
  const geometry = jellyGeometry();
  const rand = createRandom(seed + 3301);
  const traits = new Float32Array(JELLYFISH_COUNT * 4);
  const size = new Float32Array(JELLYFISH_COUNT);
  for (let index = 0; index < JELLYFISH_COUNT; index += 1) {
    traits.set([table.phases[index], table.periods[index], rand() < 0.5 ? rand() * 0.25 : 0.55 + rand() * 0.45, 0], index * 4);
    size[index] = MathUtils.lerp(JELLY.size.min, JELLY.size.max, rand());
  }
  geometry.setAttribute("aJelly", new InstancedBufferAttribute(traits, 4));
  const material = new ShaderMaterial({
    vertexShader: JELLY_VERTEX,
    fragmentShader: JELLY_FRAGMENT,
    uniforms: {
      ...fogUniforms(),
      uTime: time,
      uCyan: { value: new Vector3(...JELLY_COLORS.cyan) },
      uGold: { value: new Vector3(...JELLY_COLORS.gold) },
      uGlow: { value: JELLY_COLORS.glow },
    },
    defines: { JELLY_SQUEEZE: glslFloat(JELLY_SQUEEZE), JELLY_STRETCH: glslFloat(JELLY_STRETCH) },
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
    fog: true,
  });
  const mesh = markParticles(new InstancedMesh(geometry, material, JELLYFISH_COUNT), JELLYFISH_COUNT);
  mesh.name = "jellyfish";
  mesh.frustumCulled = false;
  mesh.renderOrder = RENDER_ORDER.jelly;
  return { mesh, table, pose: { position: [0, 0, 0], pulse: 0 }, matrix: new Matrix4(), size };
}

function updateJellies(rig: JellyRig, tSec: number): void {
  for (let index = 0; index < rig.mesh.count; index += 1) {
    jellyPose(rig.table, index, tSec, rig.pose);
    const scale = rig.size[index];
    rig.matrix.makeScale(scale, scale, scale).setPosition(rig.pose.position[0], rig.pose.position[1], rig.pose.position[2]);
    rig.mesh.setMatrixAt(index, rig.matrix);
  }
  rig.mesh.instanceMatrix.needsUpdate = true;
}

export type DriftStyle = { name: string; color: readonly number[]; size: readonly number[]; ring: number; box: Box; motion: DriftMotion; count: number };

/** Lớp hạt trôi một lệnh vẽ: quad hướng về camera, vị trí tính trong vertex shader từ `DriftTable` và `uTime`. */
export function createDriftLayer(seed: number, time: IUniform<number>, style: DriftStyle): { mesh: InstancedMesh; table: DriftTable } {
  const table = createDriftTable(seed + style.count, style.count, style.box, style.motion);
  const geometry = new PlaneGeometry(2, 2);
  geometry.setAttribute("aStart", new InstancedBufferAttribute(table.starts, 3));
  geometry.setAttribute("aSpeed", new InstancedBufferAttribute(table.speeds, 1));
  geometry.setAttribute("aPhase", new InstancedBufferAttribute(table.phases, 1));
  const material = new ShaderMaterial({
    vertexShader: BUBBLE_VERTEX,
    fragmentShader: BUBBLE_FRAGMENT,
    uniforms: {
      ...fogUniforms(),
      uTime: time,
      uBoxMin: { value: new Vector3(...style.box.min) },
      uBoxHeight: { value: style.box.max[1] - style.box.min[1] },
      uSway: { value: style.motion.sway },
      uSize: { value: new Vector2(style.size[0], style.size[1]) },
      uRing: { value: style.ring },
      uColor: { value: new Color(style.color[0], style.color[1], style.color[2]) },
    },
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    fog: true,
  });
  const mesh = markParticles(new InstancedMesh(geometry, material, style.count), style.count);
  mesh.name = style.name;
  mesh.frustumCulled = false;
  mesh.renderOrder = RENDER_ORDER.drift;
  mesh.userData.driftTable = table;
  return { mesh, table };
}

/** Tham số dựng sinh vật biển: hạt giống và uniform thời gian dùng chung của cõi. */
type SeaLifeOptions = { seed: number; time: IUniform<number> };

/**
 * Sinh vật Đáy biển: ba đàn cá bơi theo quỹ đạo kèm độ trễ, sứa phát sáng nhịp co bóp, bong bóng nổi lên và phù du lơ lửng.
 * Mọi chuyển động là hàm thuần của `tSec`: cá/sứa đặt ma trận trên CPU bằng bảng dựng một lần, bong bóng/phù du tính hoàn toàn trong vertex shader.
 *
 * @param opts.seed Hạt giống cho độ lệch, pha và vị trí; cùng seed cho cùng cảnh.
 * @param opts.time Uniform thời gian dùng chung của cõi; `update` đặt lại bằng `tSec`.
 * @remarks Cá giữ nguyên thứ tự xen kẽ giữa các đàn nên cắt từ đuôi theo mật độ vẫn còn đủ ba đàn.
 */
export function createSeaLife(opts: SeaLifeOptions): Atmosphere {
  const group = new Group();
  group.name = "sea-life";
  const fish = createFish(opts.seed, opts.time);
  const jellies = createJellies(opts.seed, opts.time);
  const bubbles = createDriftLayer(opts.seed, opts.time, { name: "bubbles", color: BUBBLE_STYLE.color, size: BUBBLE_STYLE.size, ring: BUBBLE_STYLE.ring, box: BUBBLE_BOX, motion: BUBBLE_MOTION, count: BUBBLE_COUNT });
  const plankton = createDriftLayer(opts.seed, opts.time, { name: "plankton", color: PLANKTON_STYLE.color, size: PLANKTON_STYLE.size, ring: PLANKTON_STYLE.ring, box: PLANKTON_BOX, motion: PLANKTON_MOTION, count: PLANKTON_COUNT });
  group.add(fish.mesh, jellies.mesh, bubbles.mesh, plankton.mesh);
  const update = (tSec: number): void => {
    opts.time.value = tSec;
    updateFish(fish, tSec);
    updateJellies(jellies, tSec);
  };
  update(0);
  return {
    group,
    update,
    setQuality(quality) {
      for (const layer of [fish.mesh, jellies.mesh, bubbles.mesh, plankton.mesh]) layer.count = visibleCount(layer.userData.particleBase as number, quality.particleDensity);
    },
    dispose() {
      disposeTrees([group]);
    },
  };
}
