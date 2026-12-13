import { BufferAttribute, BufferGeometry, Color } from "three";
import { cornerLift, GOLD_TRIM, ROOF_RISE } from "@/lib/scene3d/xianxia/realms/pagoda-layout";
import { TILE_SIZE } from "@/lib/scene3d/xianxia/realms/pagoda-details";

const ROOF_GRID = 20;
const ROOF_COURSES = 9;
const COURSE_RELIEF = 0.07;
const FASCIA_HEIGHT = 0.7;
const HIP_RIDGE_WIDTH = 0.075;
const ROOF_TILE_DARK = new Color("#0a3f78");
const ROOF_TILE_LIGHT = new Color("#2a86cc");
const TILES_PER_TEXTURE = 4;

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** 1 trên đường bờ nóc chéo góc (|u| ≈ |v|), giảm dần ra hai bên. */
function hipRidge(u: number, v: number): number {
  return 1 - smoothstep(0.0, HIP_RIDGE_WIDTH, Math.abs(Math.abs(u) - Math.abs(v)));
}

type RoofBuffers = { positions: Float32Array; colors: Float32Array; uvs: Float32Array; indices: number[] };

/** Thêm dải diềm mái (vàng) rủ xuống `FASCIA_HEIGHT` quanh mép hiên để mái có độ dày khi nhìn ngang. */
function addFascia(buffers: RoofBuffers): RoofBuffers {
  const { positions, colors, uvs, indices } = buffers;
  const stride = ROOF_GRID + 1;
  const loop: number[] = [];
  for (let step = 0; step < ROOF_GRID; step++) loop.push(step);
  for (let step = 0; step < ROOF_GRID; step++) loop.push(step * stride + ROOF_GRID);
  for (let step = 0; step < ROOF_GRID; step++) loop.push(ROOF_GRID * stride + ROOF_GRID - step);
  for (let step = 0; step < ROOF_GRID; step++) loop.push((ROOF_GRID - step) * stride);
  const baseCount = positions.length / 3;
  const nextPositions = new Float32Array(positions.length + loop.length * 3);
  const nextColors = new Float32Array(colors.length + loop.length * 3);
  const nextUvs = new Float32Array(uvs.length + loop.length * 2);
  nextPositions.set(positions);
  nextColors.set(colors);
  nextUvs.set(uvs);
  loop.forEach((source, index) => {
    const slot = (baseCount + index) * 3;
    nextPositions.set([positions[source * 3], positions[source * 3 + 1] - FASCIA_HEIGHT, positions[source * 3 + 2]], slot);
    nextColors.set([GOLD_TRIM.r, GOLD_TRIM.g, GOLD_TRIM.b], slot);
    nextUvs.set([uvs[source * 2], uvs[source * 2 + 1]], (baseCount + index) * 2);
  });
  const nextIndices = [...indices];
  loop.forEach((source, index) => {
    const next = (index + 1) % loop.length;
    nextIndices.push(source, baseCount + index, loop[next], loop[next], baseCount + index, baseCount + next);
  });
  return { positions: nextPositions, colors: nextColors, uvs: nextUvs, indices: nextIndices };
}

/** Toạ độ ngói theo mặt mái: hàng ngói chạy song song với mép hiên của mặt đó. */
function tileUv(u: number, v: number, half: number): [number, number] {
  const scale = half / (TILE_SIZE * TILES_PER_TEXTURE);
  return Math.abs(u) > Math.abs(v) ? [v * scale, u * scale] : [u * scale, v * scale];
}

/**
 * Mái cong kiểu Á Đông: mặt chóp vuông lõm dần lên đỉnh, bốn góc hiên vểnh lên, luống ngói nhô theo hàng,
 * diềm vàng, bờ nóc vàng ở bốn đường chéo. Gốc ở tâm hiên, mặt phẳng hiên ở y = 0; có uv để dán hoạ tiết ngói.
 */
export function roofGeometry(half: number): BufferGeometry {
  const stride = ROOF_GRID + 1;
  const positions = new Float32Array(stride * stride * 3);
  const colors = new Float32Array(stride * stride * 3);
  const uvs = new Float32Array(stride * stride * 2);
  const dark = ROOF_TILE_DARK;
  const light = ROOF_TILE_LIGHT;
  for (let row = 0; row < stride; row++) {
    for (let column = 0; column < stride; column++) {
      const u = (column / ROOF_GRID) * 2 - 1;
      const v = (row / ROOF_GRID) * 2 - 1;
      const reach = Math.max(Math.abs(u), Math.abs(v));
      const corner = Math.pow(Math.abs(u) * Math.abs(v), 2.5);
      const sag = Math.pow(1 - reach, 1.7);
      const slot = (row * stride + column) * 3;
      const course = 0.5 + 0.5 * Math.sin(reach * ROOF_COURSES * Math.PI * 2);
      positions[slot] = u * half;
      positions[slot + 1] = ROOF_RISE * sag + cornerLift(half) * corner + COURSE_RELIEF * course * (1 - smoothstep(0.9, 1, reach));
      positions[slot + 2] = v * half;
      const shade = 0.55 + 0.45 * course;
      const trim = Math.max(smoothstep(0.9, 0.97, reach), hipRidge(u, v) * 0.85);
      colors[slot] = dark.r + (light.r - dark.r) * shade + (GOLD_TRIM.r - dark.r) * trim;
      colors[slot + 1] = dark.g + (light.g - dark.g) * shade + (GOLD_TRIM.g - dark.g) * trim;
      colors[slot + 2] = dark.b + (light.b - dark.b) * shade + (GOLD_TRIM.b - dark.b) * trim;
      uvs.set(tileUv(u, v, half), (row * stride + column) * 2);
    }
  }
  const indices: number[] = [];
  for (let row = 0; row < ROOF_GRID; row++) {
    for (let column = 0; column < ROOF_GRID; column++) {
      const a = row * stride + column;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const skirt = addFascia({ positions, colors, uvs, indices });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(skirt.positions, 3));
  geometry.setAttribute("color", new BufferAttribute(skirt.colors, 3));
  geometry.setAttribute("uv", new BufferAttribute(skirt.uvs, 2));
  geometry.setIndex(skirt.indices);
  geometry.computeVertexNormals();
  return geometry;
}
