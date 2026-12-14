import { BufferAttribute, BufferGeometry, Color, Group, Mesh } from "three";
import { rockTone, withMoonRim } from "@/lib/scene3d/xianxia/realms/island-dressing";
import { createPagoda } from "@/lib/scene3d/xianxia/realms/pagoda";
import { sharedAsset } from "@/lib/scene3d/xianxia/realms/shared-assets";

/** Đỉnh núi: `height` cao nhất ở tâm, `radius` bán kính chân (ngoài đó phẳng về 0), `ridges` số sống núi toả ra từ đỉnh. */
export type PeakSpec = { seed: number; height: number; radius: number; ridges: number };

const GRID_CELLS = 112;
const GRID_REACH = 1.2;
const FOOTPRINT_RATIO = 1.02;
const PLATEAU_RADIUS = 7;
const SUMMIT_DOME = { radius: 3, rise: 1 } as const;
const MAIN_FALLOFF = 2;
const RIDGE_DEPTH = 0.26;
const EDGE_FADE = { from: 0.82, to: 1 } as const;
const SUMMIT_COUNT = 3;
const SUMMIT_REACH = { min: 0.5, max: 0.66 } as const;
const SUMMIT_SIZE = { min: 0.2, max: 0.3 } as const;
const SUMMIT_SPREAD = 0.17;
const NOISE = {
  rampUnits: 0.25,
  octaves: [
    { scale: 0.05, amplitude: 0.1 },
    { scale: 0.115, amplitude: 0.045 },
    { scale: 0.26, amplitude: 0.018 },
  ],
} as const;
const TERRACE = { step: 9, softness: 0.6, rampUnits: 0.12 } as const;
const GULLY = { depth: 0.3, harmonics: [{ count: 7, weight: 1 }, { count: 13, weight: 0.6 }, { count: 23, weight: 0.35 }], twist: 0.045 } as const;
const ROOT_DEPTH = 16;
const ROOT_FROM = 0.55;
const SHRINE = { scale: 0.55, sink: 1.5 } as const;
const PLATEAU_SLOPE_NORMAL = 0.72;
const ROCK_LOW = new Color("#6a6858");
const ROCK_HIGH = new Color("#a89c86");
const ROCK_SUMMIT = new Color("#e8dcc8");
const ROCK_STEEP = new Color("#55503f");
const FOREST = new Color("#628a50");
const MIST_TINT = new Color("#f2c8a0");
const COLOR_TONE = 0.95;
const MIST_BAND = { height: 0.42, width: 0.1, strength: 0.34 } as const;
const CLOUD_BASE_MIST = { fullBelow: 6, clearAbove: 20 } as const;
const FOREST_LINE = 0.3;
const SUMMIT_FROST = { from: 0.7, to: 0.95 } as const;
const RIM_COLOR = new Color("#ff9447");
const HASH_STEP = { x: 12.9898, y: 78.233, scale: 43758.5453 } as const;

const lerp = (from: number, to: number, amount: number): number => from + (to - from) * amount;

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

function smoothstep(from: number, to: number, value: number): number {
  const ratio = clamp01((value - from) / (to - from));
  return ratio * ratio * (3 - 2 * ratio);
}

function fract(value: number): number {
  return value - Math.floor(value);
}

function hash(seed: number, x: number, y: number): number {
  return fract(Math.sin(seed * HASH_STEP.x + x * HASH_STEP.y + y * 37.719) * HASH_STEP.scale);
}

function valueNoise(seed: number, x: number, z: number): number {
  const cellX = Math.floor(x);
  const cellZ = Math.floor(z);
  const easedX = smoothstep(0, 1, x - cellX);
  const easedZ = smoothstep(0, 1, z - cellZ);
  const near = lerp(hash(seed, cellX, cellZ), hash(seed, cellX + 1, cellZ), easedX);
  const far = lerp(hash(seed, cellX, cellZ + 1), hash(seed, cellX + 1, cellZ + 1), easedX);
  return lerp(near, far, easedZ);
}

function ridgedNoise(seed: number, x: number, z: number): number {
  return 1 - Math.abs(valueNoise(seed, x, z) * 2 - 1);
}

function rockRoughness(spec: PeakSpec, x: number, z: number): number {
  return NOISE.octaves.reduce((sum, octave, index) => sum + (ridgedNoise(spec.seed + index, x * octave.scale, z * octave.scale) - 0.5) * octave.amplitude, 0);
}

/** Bậc đá: kéo độ cao về các thềm cách nhau `TERRACE.step` (vách đứng xen thềm phẳng), `softness` 0 = thềm cứng, 1 = không bậc. */
function terraced(height: number): number {
  const ratio = height / TERRACE.step;
  const whole = Math.floor(ratio);
  const local = ratio - whole;
  return (whole + lerp(smoothstep(0.35, 0.65, local), local, TERRACE.softness)) * TERRACE.step;
}

function summitBump(spec: PeakSpec, index: number, x: number, z: number): number {
  const angle = hash(spec.seed, index, 1) * Math.PI * 2;
  const reach = lerp(SUMMIT_REACH.min, SUMMIT_REACH.max, hash(spec.seed, index, 2)) * spec.radius;
  const size = lerp(SUMMIT_SIZE.min, SUMMIT_SIZE.max, hash(spec.seed, index, 3)) * spec.height;
  const distance = Math.hypot(x - Math.cos(angle) * reach, z - Math.sin(angle) * reach) / (SUMMIT_SPREAD * spec.radius);
  return size * Math.exp(-distance * distance * 0.5);
}

/** Rãnh khe núi toả ra từ đỉnh: tổng hài hoà nguyên theo góc (khép kín không có đường nối), xoắn nhẹ theo bán kính, dạng sống núi sắc (1 − |g|). */
function gullyRidge(spec: PeakSpec, angle: number, radial: number): number {
  const total = GULLY.harmonics.reduce((sum, harmonic, index) => sum + harmonic.weight * Math.sin(harmonic.count * angle + spec.seed * (index + 1) + radial * GULLY.twist), 0);
  const weights = GULLY.harmonics.reduce((sum, harmonic) => sum + harmonic.weight, 0);
  return 1 - Math.abs(total / weights);
}

function mainMass(spec: PeakSpec, x: number, z: number, radial: number): number {
  const plateau = Math.max(radial - PLATEAU_RADIUS, 0) / (spec.radius - PLATEAU_RADIUS);
  const angle = Math.atan2(z, x);
  const ridge = 1 + RIDGE_DEPTH * Math.cos(spec.ridges * angle + spec.seed) * plateau + GULLY.depth * (gullyRidge(spec, angle, radial) - 0.6) * Math.min(1, plateau * 3);
  const base = spec.height * Math.pow(Math.max(1 - plateau, 0), MAIN_FALLOFF) * ridge;
  const dome = SUMMIT_DOME.rise * Math.max(1 - radial / SUMMIT_DOME.radius, 0) ** 2;
  return base + dome;
}

/**
 * Độ cao thân núi tại (x, z) so với tâm đỉnh: khối chính có sống núi toả ra, {@link SUMMIT_COUNT} đỉnh phụ, nhiễu đá, mờ về 0 ở mép chân (ngoài `radius` là 0).
 *
 * @remarks Tất định theo `spec.seed`; cao nhất ở tâm.
 */
export function peakHeight(spec: PeakSpec, x: number, z: number): number {
  const radial = Math.hypot(x, z);
  const unit = radial / spec.radius;
  const plateauUnit = PLATEAU_RADIUS / spec.radius;
  if (unit >= EDGE_FADE.to) return 0;
  let height = mainMass(spec, x, z, radial);
  const summitMask = smoothstep(PLATEAU_RADIUS, PLATEAU_RADIUS * 3, radial);
  for (let index = 0; index < SUMMIT_COUNT; index += 1) height += summitBump(spec, index, x, z) * summitMask;
  height += rockRoughness(spec, x, z) * spec.height * smoothstep(plateauUnit, plateauUnit + NOISE.rampUnits, unit);
  height = lerp(height, terraced(height), smoothstep(plateauUnit, plateauUnit + TERRACE.rampUnits, unit));
  const fade = 1 - smoothstep(EDGE_FADE.from, EDGE_FADE.to, unit);
  return Math.max(height * fade, 0);
}

type SurfacePoint = { x: number; y: number; z: number; normalY: number };

function rockColor(spec: PeakSpec, point: SurfacePoint, out: Color): Color {
  const { x, y, z, normalY } = point;
  const level = clamp01(y / spec.height);
  out.copy(ROCK_LOW).lerp(ROCK_HIGH, smoothstep(0.1, 0.65, level)).lerp(ROCK_SUMMIT, smoothstep(SUMMIT_FROST.from, SUMMIT_FROST.to, level));
  const steep = 1 - smoothstep(PLATEAU_SLOPE_NORMAL - 0.25, PLATEAU_SLOPE_NORMAL + 0.1, normalY);
  out.lerp(ROCK_STEEP, steep * 0.7);
  const forest = (1 - smoothstep(FOREST_LINE - 0.15, FOREST_LINE + 0.1, level)) * smoothstep(0.3, 0.7, normalY);
  out.lerp(FOREST, forest * 0.9);
  out.multiplyScalar(COLOR_TONE * rockTone(x, y, z));
  const band = Math.exp(-(((level - MIST_BAND.height) / MIST_BAND.width) ** 2)) * (0.55 + 0.45 * valueNoise(spec.seed + 2, x * 0.05, z * 0.05));
  out.lerp(MIST_TINT, band * MIST_BAND.strength);
  const cloudFoot = 1 - smoothstep(CLOUD_BASE_MIST.fullBelow, CLOUD_BASE_MIST.clearAbove, y);
  return out.lerp(MIST_TINT, cloudFoot * 0.8);
}

function rootedHeight(spec: PeakSpec, x: number, z: number): number {
  const unit = Math.hypot(x, z) / spec.radius;
  return peakHeight(spec, x, z) - ROOT_DEPTH * smoothstep(ROOT_FROM, EDGE_FADE.to, unit);
}

function isInsideFootprint(column: number, row: number): boolean {
  const centerOffset = GRID_CELLS / 2;
  const cellX = (column + 0.5 - centerOffset) / centerOffset;
  const cellZ = (row + 0.5 - centerOffset) / centerOffset;
  return Math.hypot(cellX, cellZ) * GRID_REACH <= FOOTPRINT_RATIO;
}

function buildPeakGeometry(spec: PeakSpec): BufferGeometry {
  const side = GRID_CELLS + 1;
  const reach = spec.radius * GRID_REACH;
  const positions = new Float32Array(side * side * 3);
  for (let row = 0; row < side; row += 1) {
    for (let column = 0; column < side; column += 1) {
      const x = lerp(-reach, reach, column / GRID_CELLS);
      const z = lerp(-reach, reach, row / GRID_CELLS);
      positions.set([x, rootedHeight(spec, x, z), z], (row * side + column) * 3);
    }
  }
  const indices: number[] = [];
  for (let row = 0; row < GRID_CELLS; row += 1) {
    for (let column = 0; column < GRID_CELLS; column += 1) {
      const origin = row * side + column;
      if (!isInsideFootprint(column, row)) continue;
      indices.push(origin, origin + side, origin + 1, origin + 1, origin + side, origin + side + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const normals = geometry.getAttribute("normal");
  const colors = new Float32Array(side * side * 3);
  const tone = new Color();
  for (let vertex = 0; vertex < side * side; vertex += 1) {
    rockColor(spec, { x: positions[vertex * 3], y: positions[vertex * 3 + 1], z: positions[vertex * 3 + 2], normalY: normals.getY(vertex) }, tone);
    colors.set([tone.r, tone.g, tone.b], vertex * 3);
  }
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  return geometry;
}

function specKey(spec: PeakSpec): string {
  return `peak:${spec.seed}:${spec.height}:${spec.radius}:${spec.ridges}`;
}

/**
 * Đỉnh núi nhô khỏi biển mây: thân đá một lưới cao độ có sống núi, đỉnh phụ, rừng thông xanh ở chân, đá sáng dần và phủ sương nhạt lên đỉnh,
 * viền nắng ấm ở rìa nhìn nghiêng, đình nhỏ trên đỉnh. Chân núi chìm xuống dưới 0 để mây che gốc.
 *
 * @param spec Hình núi; cùng spec cho cùng thân đá, dùng chung giữa các lần dựng (tài sản dùng chung).
 * @remarks Tâm đỉnh ở gốc toạ độ của nhóm `peak`; đặt cõi bằng `position`.
 */
export function createPeak(spec: PeakSpec): Group {
  const group = new Group();
  group.name = "peak";
  const rock = new Mesh(sharedAsset(specKey(spec), () => buildPeakGeometry(spec)), withMoonRim({ vertexColors: true, roughness: 0.92, metalness: 0.02 }, RIM_COLOR));
  rock.name = "peak-rock";
  const shrine = createPagoda({ detail: "far" });
  shrine.name = "peak-shrine";
  shrine.scale.setScalar(SHRINE.scale);
  shrine.position.y = peakHeight(spec, 0, 0) - SHRINE.sink;
  group.add(rock, shrine);
  return group;
}
