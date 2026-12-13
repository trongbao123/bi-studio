import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, UnsignedByteType } from "three";
import { createRandom } from "@/lib/scene3d/random";
import { sharedAsset } from "@/lib/scene3d/xianxia/realms/shared-assets";

/** Atlas phù văn: lưới `cells × cells` ô vuông `cellPx` điểm ảnh (512×512, 64 chữ), dựng từ `seed`. */
export const RUNE_ATLAS = { cells: 8, cellPx: 64, seed: 7 } as const;

/** Một nét chữ trong toạ độ ô [0,1]²: hai đầu mút, độ cong ngang (so với độ dài nét) và nửa bề dày. */
export type RuneStroke = { from: readonly [number, number]; to: readonly [number, number]; bend: number; width: number };

const LATTICE = [0.1, 0.3, 0.5, 0.7, 0.9] as const;
const STROKE_COUNT = { min: 3, extra: 5 } as const;
const STROKE_LENGTH = { min: 0.25, max: 0.62 } as const;
const STROKE_BEND = 0.22;
const STROKE_HALF_WIDTH = { min: 0.042, spread: 0.02 } as const;
const GLYPH_SEED_STRIDE = 131;
const SEED_STRIDE = 977;
const SEED_OFFSET = 17;
const MAX_ATTEMPTS = 24;
const CURVE_SEGMENTS = 6;
const CHANNELS = 4;
const OPAQUE = 255;

const ANTI_ALIAS = 1 / RUNE_ATLAS.cellPx;

type Point = readonly [number, number];

function latticePoint(rand: () => number): Point {
  return [LATTICE[Math.floor(rand() * LATTICE.length)], LATTICE[Math.floor(rand() * LATTICE.length)]];
}

function strokeLength(from: Point, to: Point): number {
  return Math.hypot(to[0] - from[0], to[1] - from[1]);
}

function nextStroke(rand: () => number): RuneStroke {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const from = latticePoint(rand);
    const to = latticePoint(rand);
    const length = strokeLength(from, to);
    if (length >= STROKE_LENGTH.min && length <= STROKE_LENGTH.max) {
      return { from, to, bend: (rand() * 2 - 1) * STROKE_BEND, width: STROKE_HALF_WIDTH.min + rand() * STROKE_HALF_WIDTH.spread };
    }
  }
  return { from: [LATTICE[1], LATTICE[1]], to: [LATTICE[3], LATTICE[3]], bend: 0, width: STROKE_HALF_WIDTH.min };
}

/** Các nét của chữ `glyph`: 3–7 nét nối các điểm lưới (0,1…0,9), tất định theo (`seed`, `glyph`). */
export function runeStrokes(seed: number, glyph: number): readonly RuneStroke[] {
  const rand = createRandom(seed * SEED_STRIDE + glyph * GLYPH_SEED_STRIDE + SEED_OFFSET);
  const count = STROKE_COUNT.min + Math.floor(rand() * STROKE_COUNT.extra);
  return Array.from({ length: count }, () => nextStroke(rand));
}

function curvePoints(stroke: RuneStroke): Point[] {
  const alongX = stroke.to[0] - stroke.from[0];
  const alongY = stroke.to[1] - stroke.from[1];
  return Array.from({ length: CURVE_SEGMENTS + 1 }, (_, step) => {
    const ratio = step / CURVE_SEGMENTS;
    const arch = 4 * ratio * (1 - ratio) * stroke.bend;
    return [stroke.from[0] + alongX * ratio - alongY * arch, stroke.from[1] + alongY * ratio + alongX * arch] as const;
  });
}

function squaredDistanceToSegment(px: number, py: number, from: Point, to: Point): number {
  const alongX = to[0] - from[0];
  const alongY = to[1] - from[1];
  const lengthSquared = alongX * alongX + alongY * alongY;
  const ratio = lengthSquared === 0 ? 0 : Math.min(1, Math.max(0, ((px - from[0]) * alongX + (py - from[1]) * alongY) / lengthSquared));
  const offsetX = px - (from[0] + alongX * ratio);
  const offsetY = py - (from[1] + alongY * ratio);
  return offsetX * offsetX + offsetY * offsetY;
}

function pixelRange(points: readonly Point[], axis: 0 | 1, margin: number): [number, number] {
  const values = points.map((point) => point[axis]);
  const low = Math.floor((Math.min(...values) - margin) * RUNE_ATLAS.cellPx);
  const high = Math.ceil((Math.max(...values) + margin) * RUNE_ATLAS.cellPx);
  return [Math.max(0, low), Math.min(RUNE_ATLAS.cellPx - 1, high)];
}

function paintStroke(coverage: Float32Array, stroke: RuneStroke): void {
  const points = curvePoints(stroke);
  const margin = stroke.width + ANTI_ALIAS;
  const [firstColumn, lastColumn] = pixelRange(points, 0, margin);
  const [firstRow, lastRow] = pixelRange(points, 1, margin);
  for (let row = firstRow; row <= lastRow; row += 1) {
    for (let column = firstColumn; column <= lastColumn; column += 1) {
      const x = (column + 0.5) / RUNE_ATLAS.cellPx;
      const y = (row + 0.5) / RUNE_ATLAS.cellPx;
      let nearestSquared = Infinity;
      for (let step = 0; step < CURVE_SEGMENTS; step += 1) nearestSquared = Math.min(nearestSquared, squaredDistanceToSegment(x, y, points[step], points[step + 1]));
      const level = Math.min(1, Math.max(0, (stroke.width + ANTI_ALIAS - Math.sqrt(nearestSquared)) / (2 * ANTI_ALIAS)));
      const slot = row * RUNE_ATLAS.cellPx + column;
      coverage[slot] = Math.max(coverage[slot], level);
    }
  }
}

/**
 * Atlas phù văn RGBA8 có mipmap: trắng, độ phủ nằm ở kênh alpha. Mỗi nét chỉ tô trong hộp bao của chính nó theo khoảng cách tới đường cong, khử răng cưa bằng dải chuyển một điểm ảnh.
 *
 * @param seed Hạt giống của bộ chữ; cùng seed cho cùng từng byte.
 */
export function createRuneAtlas(seed: number): DataTexture {
  const { cells, cellPx } = RUNE_ATLAS;
  const side = cells * cellPx;
  const texels = new Uint8Array(side * side * CHANNELS);
  const coverage = new Float32Array(cellPx * cellPx);
  for (let glyph = 0; glyph < cells * cells; glyph += 1) {
    coverage.fill(0);
    for (const stroke of runeStrokes(seed, glyph)) paintStroke(coverage, stroke);
    const originX = (glyph % cells) * cellPx;
    const originY = Math.floor(glyph / cells) * cellPx;
    for (let row = 0; row < cellPx; row += 1) {
      for (let column = 0; column < cellPx; column += 1) {
        const at = ((originY + row) * side + originX + column) * CHANNELS;
        texels[at] = OPAQUE;
        texels[at + 1] = OPAQUE;
        texels[at + 2] = OPAQUE;
        texels[at + 3] = Math.round(coverage[row * cellPx + column] * OPAQUE);
      }
    }
  }
  const atlas = new DataTexture(texels, side, side, RGBAFormat, UnsignedByteType);
  atlas.generateMipmaps = true;
  atlas.minFilter = LinearMipmapLinearFilter;
  atlas.magFilter = LinearFilter;
  atlas.needsUpdate = true;
  return atlas;
}

const SHARED_ATLAS_KEY = "rune-atlas";

/** Atlas phù văn dùng chung của mọi cõi (`sharedAsset`): realm không dispose, world nhả khi bên cuối giải phóng cache. */
export function getRuneAtlas(): DataTexture {
  return sharedAsset(SHARED_ATLAS_KEY, () => createRuneAtlas(RUNE_ATLAS.seed));
}

/** Ô của chữ `glyph` trong atlas: `[u0, v0, du, dv]` ghi vào `out` (chữ 0 ở ô cột 0, hàng 0; hàng đếm từ dưới lên theo dữ liệu texture). */
export function runeCellUv(glyph: number, out: [number, number, number, number]): [number, number, number, number] {
  const size = 1 / RUNE_ATLAS.cells;
  out[0] = (glyph % RUNE_ATLAS.cells) * size;
  out[1] = Math.floor(glyph / RUNE_ATLAS.cells) * size;
  out[2] = size;
  out[3] = size;
  return out;
}
