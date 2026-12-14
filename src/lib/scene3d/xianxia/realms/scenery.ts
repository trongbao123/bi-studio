import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  IcosahedronGeometry,
  Group,
  Mesh,
  ShaderMaterial,
  Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { sharedAsset } from "@/lib/scene3d/xianxia/realms/shared-assets";
import { createRandom } from "@/lib/scene3d/random";
import { rockTone, withMoonRim } from "@/lib/scene3d/xianxia/realms/island-dressing";
import { createSakuraGrove } from "@/lib/scene3d/xianxia/realms/sakura-tree";
import { BLOSSOM_SPOTS } from "@/lib/scene3d/xianxia/realms/tien-canh-layout";
import type { GlowItem } from "@/lib/scene3d/xianxia/realms/glow";
import { MOUNTAIN_FRAGMENT, MOUNTAIN_VERTEX } from "@/lib/scene3d/xianxia/shaders/scenery.glsl";

export const ISLAND_TOP_Y = 1.6;
const ISLAND_RADIUS = 21;
const ISLAND_DEPTH = 2.6;
const ROCK_COUNT = 16;
const STEP_COUNT = 7;
const ROCK_TOP = new Color("#2b3558");
const ROCK_BOTTOM = new Color("#0e1024");
const ROCK_MOSS = new Color("#3d7a62");
const MOSS_DEPTH = 0.9;
const STEP_COLOR = new Color("#39405c");
const LANTERN_ORANGE: [number, number, number] = [2.0, 0.75, 0.18];

/** Tô màu theo đỉnh; `colorAt` nhận thêm thành phần y của pháp tuyến mặt (1 = mặt hướng lên). */
export function paint(geometry: BufferGeometry, colorAt: (x: number, y: number, z: number, normalY: number) => Color): BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  flat.computeVertexNormals();
  const positions = flat.getAttribute("position");
  const normals = flat.getAttribute("normal");
  const colors = new Float32Array(positions.count * 3);
  for (let index = 0; index < positions.count; index++) {
    const color = colorAt(positions.getX(index), positions.getY(index), positions.getZ(index), normals.getY(index));
    colors.set([color.r, color.g, color.b], index * 3);
  }
  flat.setAttribute("color", new BufferAttribute(colors, 3));
  flat.deleteAttribute("uv");
  return flat;
}

export function jitter(geometry: BufferGeometry, rand: () => number, amount: number): void {
  const positions = geometry.getAttribute("position");
  const seen = new Map<string, number>();
  const point = new Vector3();
  for (let index = 0; index < positions.count; index++) {
    point.fromBufferAttribute(positions, index);
    const key = `${point.x.toFixed(3)},${point.y.toFixed(3)},${point.z.toFixed(3)}`;
    if (!seen.has(key)) seen.set(key, 1 + (rand() - 0.5) * 2 * amount);
    point.multiplyScalar(seen.get(key)!);
    positions.setXYZ(index, point.x, point.y, point.z);
  }
}

function rockMass(rand: () => number): BufferGeometry {
  const geometry = new IcosahedronGeometry(1, 3);
  jitter(geometry, rand, 0.06);
  geometry.scale(ISLAND_RADIUS, ISLAND_DEPTH, ISLAND_RADIUS).translate(0, ISLAND_TOP_Y - ISLAND_DEPTH, 0);
  return paint(geometry, (x, y, z) => {
    const blend = Math.min(1, Math.max(0, (y + ISLAND_DEPTH) / (ISLAND_DEPTH + ISLAND_TOP_Y)));
    const moss = Math.min(1, Math.max(0, (y - (ISLAND_TOP_Y - MOSS_DEPTH)) / MOSS_DEPTH));
    return ROCK_BOTTOM.clone().lerp(ROCK_TOP, blend).multiplyScalar(rockTone(x, y, z)).lerp(ROCK_MOSS, moss * 0.8);
  });
}

function boulders(rand: () => number): BufferGeometry[] {
  return Array.from({ length: ROCK_COUNT }, (_, index) => {
    const angle = (index / ROCK_COUNT) * Math.PI * 2 + rand() * 0.4;
    const reach = ISLAND_RADIUS * (0.9 + rand() * 0.45);
    const size = 1.6 + rand() * 2.6;
    const rock = new IcosahedronGeometry(1, 1);
    jitter(rock, rand, 0.22);
    rock.scale(size, size * (0.7 + rand() * 0.4), size).translate(Math.cos(angle) * reach, 0.1 + rand() * 0.5, Math.sin(angle) * reach);
    return paint(rock, (x, y, z) => ROCK_BOTTOM.clone().lerp(ROCK_TOP, Math.min(1, Math.max(0, (y + 1) / 4))).multiplyScalar(rockTone(x, y, z)));
  });
}

function stairs(): BufferGeometry[] {
  return Array.from({ length: STEP_COUNT }, (_, step) => {
    const top = ISLAND_TOP_Y - step * 0.3;
    const stepBox = new BoxGeometry(7.5 - step * 0.2, 0.6, 1.7).translate(0, top - 0.3, 13.2 + step * 1.55);
    return paint(stepBox, () => STEP_COLOR);
  });
}

function mergedGeometry(parts: BufferGeometry[], name: string): BufferGeometry {
  const merged = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  if (!merged) throw new Error(`Không gộp được ${name}`);
  return merged;
}

function rockGeometry(seed: number): BufferGeometry {
  const rand = createRandom(seed + 101);
  return mergedGeometry([rockMass(rand), ...boulders(rand), ...stairs()], "rock");
}

/** Đảo đá nâng tháp: khối đá lởm chởm vân dọc phủ rêu, đá tảng ven bờ, bậc thang xuống hồ, và bốn cây anh đào có cành, chùm hoa. */
export function createIsland(seed: number): Group {
  const group = new Group();
  group.name = "island";
  const rock = new Mesh(sharedAsset(`island-rock:${seed}`, () => rockGeometry(seed)), withMoonRim({ vertexColors: true, roughness: 0.9, metalness: 0.02 }));
  rock.name = "rock";
  const grove = createSakuraGrove(seed, BLOSSOM_SPOTS);
  grove.position.y = ISLAND_TOP_Y;
  group.add(rock, grove);
  return group;
}

export type MountainRing = { radius: number; baseY: number; peakHeight: number; haze: Color; peak: Color; rim: Color; seed: number; valleyAzimuth: number };

const RING_COLUMNS = 360;
const VALLEY_WIDTH = 0.42;
const VALLEY_DEPTH = 0.65;

function ridgeHeight(angle: number, ring: MountainRing, rand: () => number): number {
  const wave = 0.55 * Math.sin(angle * 5 + ring.seed) + 0.3 * Math.sin(angle * 13 + ring.seed * 2.1) + 0.15 * Math.sin(angle * 31 + ring.seed * 0.7);
  const jag = (rand() - 0.5) * 0.18;
  const base = 0.5 + 0.5 * (wave + jag);
  const away = Math.atan2(Math.sin(angle - ring.valleyAzimuth), Math.cos(angle - ring.valleyAzimuth)) / VALLEY_WIDTH;
  return ring.peakHeight * base * (1 - VALLEY_DEPTH * Math.exp(-away * away));
}

/** Dãy núi xa khép vòng quanh cảnh: dải đứng, đỉnh theo tổng sin + nhiễu, chừa một thung lũng ở hướng trăng. */
export function createMountainRing(ring: MountainRing): Mesh {
  const rand = createRandom(ring.seed);
  const positions = new Float32Array((RING_COLUMNS + 1) * 2 * 3);
  const uvs = new Float32Array((RING_COLUMNS + 1) * 2 * 2);
  for (let column = 0; column <= RING_COLUMNS; column++) {
    const angle = (column / RING_COLUMNS) * Math.PI * 2;
    const top = ring.baseY + ridgeHeight(angle, ring, rand);
    const x = Math.sin(angle) * ring.radius;
    const z = -Math.cos(angle) * ring.radius;
    positions.set([x, ring.baseY - 10, z, x, top, z], column * 6);
    uvs.set([0, 0, 0, 1], column * 4);
  }
  const indices: number[] = [];
  for (let column = 0; column < RING_COLUMNS; column++) {
    const bottom = column * 2;
    indices.push(bottom, bottom + 1, bottom + 2, bottom + 1, bottom + 3, bottom + 2);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  const material = new ShaderMaterial({
    vertexShader: MOUNTAIN_VERTEX,
    fragmentShader: MOUNTAIN_FRAGMENT,
    uniforms: { uHaze: { value: ring.haze }, uPeak: { value: ring.peak }, uRim: { value: ring.rim } },
    side: DoubleSide,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.name = "mountains";
  return mesh;
}

/** Đèn nhà dân rải theo cụm ở chân núi xa (nằm nửa trước tầm nhìn), cỡ nhỏ. */
export function villageLights(seed: number, ringRadius: number): GlowItem[] {
  const rand = createRandom(seed + 303);
  const items: GlowItem[] = [];
  for (let village = 0; village < 16; village++) {
    const angle = (rand() - 0.5) * Math.PI * 1.5;
    const spread = 0.025 + rand() * 0.03;
    const dots = 5 + Math.floor(rand() * 7);
    for (let dot = 0; dot < dots; dot++) {
      const dotAngle = angle + (rand() - 0.5) * spread;
      const reach = ringRadius * (0.9 + rand() * 0.07);
      items.push({ position: [Math.sin(dotAngle) * reach, 1.5 + rand() * 6, -Math.cos(dotAngle) * reach], size: 1.3 + rand() * 1.2, color: [2.6, 1.15, 0.3] });
    }
  }
  return items;
}

/** Đèn hoa đăng thả trên hồ quanh đảo, phía trước tháp. */
export function lakeLamps(seed: number, center: readonly [number, number, number]): GlowItem[] {
  const rand = createRandom(seed + 505);
  return Array.from({ length: 64 }, () => {
    const angle = (rand() - 0.5) * Math.PI * 1.2 + Math.PI / 2;
    const reach = ISLAND_RADIUS + 6 + rand() * 60;
    return { position: [center[0] + Math.cos(angle) * reach, 0.35, center[2] + Math.sin(angle) * reach], size: 0.55 + rand() * 0.5, color: LANTERN_ORANGE };
  });
}
