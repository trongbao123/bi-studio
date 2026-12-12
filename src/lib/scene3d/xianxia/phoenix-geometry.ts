import { BufferAttribute, BufferGeometry, ConeGeometry, DynamicDrawUsage, SphereGeometry } from "three";
import { mergeTubes, smoothPath, taperedTubeGeometry } from "@/lib/scene3d/xianxia/dragon-geometry";
import type { Vec3 } from "@/lib/scene3d/xianxia/flight-path";

const WING_SPAN_SEGMENTS = 28;
const WING_CHORD_SEGMENTS = 8;
const WING_ROOT_OFFSET = 0.22;
const WING_SPAN = 4.2;
const WING_ROOT_HEIGHT = 0.18;
const WING_DIHEDRAL = 0.35;
const WING_LEADING_ROOT = 0.6;
const WING_SWEEP = 1.7;
const WING_ROOT_CHORD = 2.7;
const WING_TIP_CHORD = 1.3;
const WING_TIP_RAKE = 1.4;

function gridIndices(columns: number, rows: number): number[] {
  const stride = rows + 1;
  const indices: number[] = [];
  for (let column = 0; column < columns; column++) {
    for (let row = 0; row < rows; row++) {
      const near = column * stride + row;
      const far = near + stride;
      indices.push(near, far, near + 1, near + 1, far, far + 1);
    }
  }
  return indices;
}

function geometryOf(positions: Float32Array, uvs: Float32Array, indices: number[]): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

/**
 * Một cánh bên phải (x ≥ 0) ở tư thế nghỉ, dạng lưới: `uv.x` = sải từ gốc ra mút (0..1), `uv.y` = dây cung từ mép trước ra mép sau (0..1).
 * Cánh trái là cùng geometry với `scale.x = -1`. Lông vũ do fragment shader cắt theo `uv`.
 */
export function makeWingGeometry(): BufferGeometry {
  const columns = WING_SPAN_SEGMENTS + 1;
  const stride = WING_CHORD_SEGMENTS + 1;
  const positions = new Float32Array(columns * stride * 3);
  const uvs = new Float32Array(columns * stride * 2);
  for (let column = 0; column < columns; column++) {
    const span = column / WING_SPAN_SEGMENTS;
    const leading = WING_LEADING_ROOT - WING_SWEEP * Math.pow(span, 1.7);
    const chord = WING_ROOT_CHORD + (WING_TIP_CHORD - WING_ROOT_CHORD) * Math.pow(span, 0.8) + WING_TIP_RAKE * Math.pow(span, 2.5);
    for (let row = 0; row < stride; row++) {
      const along = row / WING_CHORD_SEGMENTS;
      const slot = column * stride + row;
      positions.set([WING_ROOT_OFFSET + WING_SPAN * span, WING_ROOT_HEIGHT + WING_DIHEDRAL * span * span, leading - along * chord], slot * 3);
      uvs.set([span, along], slot * 2);
    }
  }
  return geometryOf(positions, uvs, gridIndices(WING_SPAN_SEGMENTS, WING_CHORD_SEGMENTS));
}

const TAIL_BLADES = 7;
const TAIL_ROWS = 30;
const TAIL_ORIGIN: Vec3 = [0, 0, -1.2];
const TAIL_FAN_STEP = 0.17;
const TAIL_LENGTH = 7.4;
const TAIL_LENGTH_FALLOFF = 0.95;
const TAIL_WIDTH = 0.5;
const TAIL_DROOP = 0.7;

/**
 * Bó lông đuôi: các lông xoè quạt quanh trục -z, mỗi lông là dải mảnh (đầu và mút nhọn).
 * `uv.x` = vị trí ngang lông (0..1), `uv.y` = từ gốc ra mút (0..1).
 */
export function makeTailGeometry(): BufferGeometry {
  const columns = 2;
  const stride = TAIL_ROWS + 1;
  const positions = new Float32Array(TAIL_BLADES * columns * stride * 3);
  const uvs = new Float32Array(TAIL_BLADES * columns * stride * 2);
  const indices: number[] = [];
  const middle = (TAIL_BLADES - 1) / 2;
  for (let blade = 0; blade < TAIL_BLADES; blade++) {
    const fan = (blade - middle) * TAIL_FAN_STEP;
    const length = TAIL_LENGTH - Math.abs(blade - middle) * TAIL_LENGTH_FALLOFF;
    const base = blade * columns * stride;
    for (let column = 0; column < columns; column++) {
      for (let row = 0; row < stride; row++) {
        const along = row / TAIL_ROWS;
        const half = TAIL_WIDTH * Math.pow(Math.sin(Math.PI * Math.pow(along, 0.55)), 0.9);
        const lateral = (column === 0 ? -1 : 1) * half;
        const slot = base + column * stride + row;
        positions.set(
          [
            TAIL_ORIGIN[0] + Math.sin(fan) * length * along + Math.cos(fan) * lateral,
            TAIL_ORIGIN[1] - TAIL_DROOP * along * along,
            TAIL_ORIGIN[2] - Math.cos(fan) * length * along + Math.sin(fan) * lateral,
          ],
          slot * 3,
        );
        uvs.set([column, along], slot * 2);
      }
    }
    for (const index of gridIndices(columns - 1, TAIL_ROWS)) indices.push(base + index);
  }
  return geometryOf(positions, uvs, indices);
}

const BODY_SIDES = 14;
const BODY_SAMPLES = 24;
const BODY_SPINE: readonly Vec3[] = [
  [0, 0.88, 1.5],
  [0, 0.66, 1.2],
  [0, 0.32, 0.8],
  [0, 0.04, 0.2],
  [0, -0.03, -0.6],
  [0, -0.1, -1.4],
];
const BODY_RADII = [0.12, 0.16, 0.3, 0.38, 0.22, 0.04];
const HEAD_CENTER: Vec3 = [0, 0.92, 1.62];
const HEAD_RADIUS = 0.24;
const HEAD_STRETCH = 1.15;
const BEAK_LENGTH = 0.46;
type CrestSpec = { side: number; reach: number };

const CREST_CURVES: readonly CrestSpec[] = [
  { side: 0, reach: 1 },
  { side: -1, reach: 0.75 },
  { side: 1, reach: 0.75 },
];

function crestGeometry(spec: CrestSpec): BufferGeometry {
  const lift = 1.1 + 0.4 * spec.reach;
  const points: Vec3[] = [
    [0.06 * spec.side, 1.12, 1.58],
    [0.18 * spec.side, 1.12 + 0.3 * spec.reach, 1.25],
    [0.3 * spec.side, lift, 0.7 * spec.reach + 0.2],
    [0.4 * spec.side, lift - 0.25, 0.1],
  ];
  return taperedTubeGeometry({ points: smoothPath(points, 12), radii: [0.06, 0.045, 0.025, 0.005], sides: 6 });
}

/** Thân, cổ, đầu, mỏ và mào phượng gộp một geometry; đầu hướng +z. Màu theo toạ độ z trong shader nên không cần `uv` có nghĩa. */
export function makeBodyGeometry(): BufferGeometry {
  const body = taperedTubeGeometry({ points: smoothPath([...BODY_SPINE], BODY_SAMPLES), radii: BODY_RADII, sides: BODY_SIDES, flatten: 0.92 });
  const head = new SphereGeometry(HEAD_RADIUS, 16, 12);
  head.scale(0.9, 0.9, HEAD_STRETCH);
  head.translate(...HEAD_CENTER);
  const beak = new ConeGeometry(0.1, BEAK_LENGTH, 10);
  beak.rotateX(Math.PI / 2);
  beak.translate(HEAD_CENTER[0], HEAD_CENTER[1] - 0.04, HEAD_CENTER[2] + HEAD_RADIUS * HEAD_STRETCH + BEAK_LENGTH / 2 - 0.08);
  return mergeTubes([body, head, beak, ...CREST_CURVES.map(crestGeometry)]);
}

export const MIN_TRAIL_POINTS = 2;
const VERTICES_PER_POINT = 2;
const INDICES_PER_SEGMENT = 6;

/**
 * Dải vệt đuôi `capacity` điểm: mỗi điểm hai đỉnh trùng vị trí (`aSide` = ∓1) cùng hướng tiếp tuyến `aTangent`;
 * `position`/`aTangent` ghi lại mỗi khung, số đoạn vẽ chỉnh bằng `drawRange`.
 */
export function makeTrailGeometry(capacity: number): BufferGeometry {
  if (!Number.isInteger(capacity) || capacity < MIN_TRAIL_POINTS) throw new Error(`makeTrailGeometry: capacity cần là số nguyên >= ${MIN_TRAIL_POINTS}, nhận ${capacity}`);
  const vertices = VERTICES_PER_POINT * capacity;
  const sides = new Float32Array(vertices);
  const indexOfPoint = new Float32Array(vertices);
  const indices: number[] = [];
  for (let point = 0; point < capacity; point++) {
    for (let side = 0; side < VERTICES_PER_POINT; side++) {
      sides[VERTICES_PER_POINT * point + side] = side === 0 ? -1 : 1;
      indexOfPoint[VERTICES_PER_POINT * point + side] = point;
    }
    if (point + 1 === capacity) continue;
    const near = VERTICES_PER_POINT * point;
    indices.push(near, near + 1, near + 2, near + 1, near + 3, near + 2);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(3 * vertices), 3).setUsage(DynamicDrawUsage));
  geometry.setAttribute("aTangent", new BufferAttribute(new Float32Array(3 * vertices), 3).setUsage(DynamicDrawUsage));
  geometry.setAttribute("aSide", new BufferAttribute(sides, 1));
  geometry.setAttribute("aIndex", new BufferAttribute(indexOfPoint, 1));
  geometry.setIndex(indices);
  geometry.setDrawRange(0, INDICES_PER_SEGMENT * (capacity - 1));
  return geometry;
}

const EMBER_CORNERS = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
] as const;

/** Hạt lửa dạng hình vuông: 4 đỉnh chung tâm `position` (ghi lại mỗi khung), `aCorner` lệch góc, `aAge` 0..1 và `aSeed` cố định. */
export function makeEmberGeometry(capacity: number, seeds: Float32Array): BufferGeometry {
  const corners = new Float32Array(capacity * 4 * 2);
  const seedPerVertex = new Float32Array(capacity * 4);
  const indices: number[] = [];
  for (let ember = 0; ember < capacity; ember++) {
    EMBER_CORNERS.forEach((corner, index) => {
      corners.set(corner, (ember * 4 + index) * 2);
      seedPerVertex[ember * 4 + index] = seeds[ember];
    });
    const first = ember * 4;
    indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(capacity * 4 * 3), 3).setUsage(DynamicDrawUsage));
  geometry.setAttribute("aAge", new BufferAttribute(new Float32Array(capacity * 4), 1).setUsage(DynamicDrawUsage));
  geometry.setAttribute("aCorner", new BufferAttribute(corners, 2));
  geometry.setAttribute("aSeed", new BufferAttribute(seedPerVertex, 1));
  geometry.setIndex(indices);
  return geometry;
}
