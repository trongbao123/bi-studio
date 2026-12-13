import { BufferAttribute, BufferGeometry } from "three";

const TWO_PI = Math.PI * 2;

const FISH_RINGS: readonly (readonly [number, number])[] = [[-0.5, 0.01], [-0.28, 0.09], [0, 0.17], [0.26, 0.12], [0.5, 0.01]];
const FISH_SIDES = 5;
const FISH_WIDTH_RATIO = 0.62;
const BELL = { rings: 7, sides: 14, radius: 0.5, height: 0.55, rimAngle: 1.7 } as const;
const TENTACLES = { count: 8, rows: 8, length: 1.5, width: 0.05, rootRadius: 0.4 } as const;

/** Thân cá hình thoi dọc trục x (đầu +x, đuôi −x), ngoài ra vây đuôi và vây lưng phẳng; khoảng 48 tam giác. */
export function fishGeometry(): BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  for (const [x, radius] of FISH_RINGS) {
    for (let side = 0; side < FISH_SIDES; side += 1) {
      const angle = (side / FISH_SIDES) * TWO_PI;
      positions.push(x, Math.cos(angle) * radius, Math.sin(angle) * radius * FISH_WIDTH_RATIO);
    }
  }
  for (let ring = 0; ring + 1 < FISH_RINGS.length; ring += 1) {
    for (let side = 0; side < FISH_SIDES; side += 1) {
      const [here, next] = [ring * FISH_SIDES + side, ring * FISH_SIDES + ((side + 1) % FISH_SIDES)];
      indices.push(here, next, here + FISH_SIDES, next, next + FISH_SIDES, here + FISH_SIDES);
    }
  }
  const tail = positions.length / 3;
  positions.push(-0.42, 0, 0, -0.74, 0.2, 0, -0.74, -0.2, 0);
  indices.push(tail, tail + 1, tail + 2, tail, tail + 2, tail + 1);
  const dorsal = positions.length / 3;
  positions.push(-0.1, 0.15, 0, 0.14, 0.15, 0, -0.18, 0.3, 0);
  indices.push(dorsal, dorsal + 1, dorsal + 2, dorsal, dorsal + 2, dorsal + 1);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Sứa gộp một geometry: chuông bán cầu hơi chùm (`aPart` = −1) và các dải xúc tu buông xuống (`aPart` = 0 ở gốc → 1 ở mút). */
export function jellyGeometry(): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const parts: number[] = [];
  const indices: number[] = [];
  const stride = BELL.sides + 1;
  for (let ring = 0; ring <= BELL.rings; ring += 1) {
    const polar = (ring / BELL.rings) * BELL.rimAngle;
    for (let side = 0; side <= BELL.sides; side += 1) {
      const azimuth = (side / BELL.sides) * TWO_PI;
      const [radial, lift] = [Math.sin(polar), Math.cos(polar)];
      positions.push(Math.cos(azimuth) * radial * BELL.radius, lift * BELL.height, Math.sin(azimuth) * radial * BELL.radius);
      normals.push(Math.cos(azimuth) * radial, lift, Math.sin(azimuth) * radial);
      parts.push(-1);
    }
  }
  for (let ring = 0; ring < BELL.rings; ring += 1) {
    for (let side = 0; side < BELL.sides; side += 1) {
      const here = ring * stride + side;
      indices.push(here, here + 1, here + stride, here + 1, here + stride + 1, here + stride);
    }
  }
  const rimY = Math.cos(BELL.rimAngle) * BELL.height;
  const rimRadius = Math.sin(BELL.rimAngle) * BELL.radius * (TENTACLES.rootRadius / BELL.radius);
  for (let strand = 0; strand < TENTACLES.count; strand += 1) {
    const azimuth = ((strand + 0.5) / TENTACLES.count) * TWO_PI;
    const [dx, dz] = [Math.cos(azimuth), Math.sin(azimuth)];
    const first = positions.length / 3;
    for (let row = 0; row <= TENTACLES.rows; row += 1) {
      const reach = row / TENTACLES.rows;
      const half = TENTACLES.width * (1 - 0.6 * reach);
      const [px, py, pz] = [dx * rimRadius * (1 - 0.35 * reach), rimY - reach * TENTACLES.length, dz * rimRadius * (1 - 0.35 * reach)];
      for (const sign of [-1, 1]) {
        positions.push(px - dz * half * sign, py, pz + dx * half * sign);
        normals.push(dx, 0, dz);
        parts.push(reach);
      }
      if (row < TENTACLES.rows) {
        const left = first + row * 2;
        indices.push(left, left + 1, left + 2, left + 1, left + 3, left + 2);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute("aPart", new BufferAttribute(new Float32Array(parts), 1));
  geometry.setIndex(indices);
  return geometry;
}
