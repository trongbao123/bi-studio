import { Color, CylinderGeometry, DataTexture, DoubleSide, Euler, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, Vector3, type BufferGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createRandom } from "@/lib/scene3d/random";
import { sharedAsset } from "@/lib/scene3d/xianxia/realms/shared-assets";
import type { Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import type { BlossomSpot } from "@/lib/scene3d/xianxia/realms/tien-canh-layout";

/** Một đoạn thân/cành: điểm đầu, điểm cuối (toạ độ cục bộ, gốc cây ở 0,0,0), bán kính gốc và cấp (0 = thân chính). */
export type Branch = { from: Vec3; to: Vec3; radius: number; depth: number };

const MAX_DEPTH = 3;
const TRUNK_SHARE = 0.55;
const TRUNK_RADIUS_RATIO = 0.055;
const RADIUS_DECAY = 0.58;
const LENGTH_DECAY = 0.7;
const MAIN_BRANCHES = 3;
const MIN_PITCH = 0.3;
const CARDS_PER_TIP = 32;
const CARD_SIZE = { min: 1.2, max: 2.1 };
const CLUSTER_RADIUS = 0.9;
const OUTWARD_BIAS = 0.9;
const TRUNK_SEGMENTS = 6;
const TRUNK_COLOR = "#3b2522";
const FLOWER_TEXTURE_SIZE = 32;
const FLOWER_CENTERS = [[0.5, 0.5, 0.26], [0.27, 0.62, 0.17], [0.72, 0.6, 0.18], [0.4, 0.26, 0.16], [0.68, 0.28, 0.15]] as const;
const PINK_DEEP = new Color("#f2619f");
const PINK_PALE = new Color("#ffe6f0");
const UP = new Vector3(0, 1, 0);

type Rand = () => number;

type Limb = { from: Vector3; direction: Vector3; length: number; radius: number; depth: number };

function outwardDirection(rand: Rand, turn: number, slot: number, count: number): Vector3 {
  const azimuth = turn + (slot / count) * Math.PI * 2 + (rand() - 0.5) * 0.7;
  const pitch = MIN_PITCH + rand() * 0.45;
  return new Vector3(Math.cos(azimuth) * Math.cos(pitch), Math.sin(pitch), Math.sin(azimuth) * Math.cos(pitch));
}

function grow(limb: Limb, crownLength: number, rand: Rand, out: Branch[]): void {
  const to = limb.from.clone().addScaledVector(limb.direction, limb.length);
  out.push({ from: limb.from.toArray() as Vec3, to: to.toArray() as Vec3, radius: limb.radius, depth: limb.depth });
  if (limb.depth >= MAX_DEPTH) return;
  const children = limb.depth === 0 ? MAIN_BRANCHES : 2 + (rand() < 0.5 ? 1 : 0);
  const turn = rand() * Math.PI * 2;
  for (let slot = 0; slot < children; slot++) {
    const outward = outwardDirection(rand, turn, slot, children);
    const direction = limb.depth === 0 ? outward : limb.direction.clone().lerp(outward, 0.6).normalize();
    const length = limb.depth === 0 ? crownLength : limb.length * LENGTH_DECAY * (0.85 + rand() * 0.3);
    grow({ from: to, direction, length, radius: limb.radius * RADIUS_DECAY, depth: limb.depth + 1 }, crownLength, rand, out);
  }
}

/**
 * Khung một cây đào: thân nghiêng nhẹ chia ba cành chính, mỗi cành chia 2–3 cấp nhỏ dần đến cành nhỏ; thuần theo (seed, height, crown).
 *
 * @param height Chiều cao thân tới chỗ chia cành chính.
 * @param crown Tầm vươn ngang của cành chính; mặc định `0.8 × height`.
 */
export function sakuraSkeleton(seed: number, height: number, crown: number = height * 0.8): Branch[] {
  const rand = createRandom(seed);
  const out: Branch[] = [];
  const lean = new Vector3((rand() - 0.5) * 0.3, 1, (rand() - 0.5) * 0.3).normalize();
  grow({ from: new Vector3(0, 0, 0), direction: lean, length: height * TRUNK_SHARE, radius: height * TRUNK_RADIUS_RATIO, depth: 0 }, crown, rand, out);
  return out;
}

function trunkGeometry(branches: readonly Branch[]): BufferGeometry {
  const parts = branches.map((branch) => {
    const from = new Vector3(...branch.from);
    const to = new Vector3(...branch.to);
    const length = from.distanceTo(to);
    const part = new CylinderGeometry(branch.radius * RADIUS_DECAY, branch.radius, length, TRUNK_SEGMENTS, 1, true);
    const turn = new Quaternion().setFromUnitVectors(UP, to.clone().sub(from).normalize());
    return part.applyQuaternion(turn).translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
  });
  const merged = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  if (!merged) throw new Error("Không gộp được thân cây đào");
  return merged;
}

/** Hình hoa: vài đoá tròn xếp thành chùm, tâm sáng viền hồng đậm, chừa lỗ trống giữa các đoá (alpha cắt). */
function flowerTexture(): DataTexture {
  const size = FLOWER_TEXTURE_SIZE;
  const texels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      const v = (y + 0.5) / size;
      let depth = 0;
      for (const [cx, cy, radius] of FLOWER_CENTERS) depth = Math.max(depth, 1 - Math.hypot(u - cx, v - cy) / radius);
      const inside = depth > 0;
      const rim = inside ? 1 - Math.min(1, depth * 2.4) : 0;
      const tone = inside ? 0.78 + 0.22 * depth + 0.2 * rim : 0;
      texels.set([Math.min(255, Math.round(tone * 255)), Math.round(tone * 215), Math.round(tone * 232), inside ? 255 : 0], (y * size + x) * 4);
    }
  }
  const texture = new DataTexture(texels, size, size);
  texture.needsUpdate = true;
  return texture;
}

const FLOWER_TEXTURE_KEY = "sakura-flower-texture";

function blossomMaterial(): MeshStandardMaterial {
  const map = sharedAsset(FLOWER_TEXTURE_KEY, flowerTexture);
  return new MeshStandardMaterial({ map, emissiveMap: map, color: new Color(1.0, 0.82, 0.92), emissive: new Color("#ff6aa6"), emissiveIntensity: 0.3, alphaTest: 0.5, side: DoubleSide, roughness: 0.85 });
}

function tipsOf(skeleton: readonly Branch[]): Vec3[] {
  const starts = new Set(skeleton.map((branch) => branch.from.join(",")));
  return skeleton.filter((branch) => !starts.has(branch.to.join(","))).map((branch) => branch.to);
}

function placeCards(mesh: InstancedMesh, trees: readonly { base: Vector3; tips: readonly Vec3[] }[], rand: Rand): void {
  const matrix = new Matrix4();
  const position = new Vector3();
  const rotation = new Quaternion();
  const scale = new Vector3();
  const tone = new Color();
  let index = 0;
  for (const { base, tips } of trees) for (const tip of tips) {
    const outward = new Vector3(tip[0] - base.x, 0, tip[2] - base.z).normalize().multiplyScalar(OUTWARD_BIAS);
    for (let card = 0; card < CARDS_PER_TIP; card++) {
      const direction = new Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize().add(outward).normalize();
      position.set(tip[0], tip[1], tip[2]).addScaledVector(direction, CLUSTER_RADIUS * (0.35 + 0.65 * Math.cbrt(rand())));
      rotation.setFromEuler(new Euler(rand() * Math.PI * 2, rand() * Math.PI * 2, rand() * Math.PI * 2));
      scale.setScalar(CARD_SIZE.min + (CARD_SIZE.max - CARD_SIZE.min) * rand());
      mesh.setMatrixAt(index, matrix.compose(position, rotation, scale));
      mesh.setColorAt(index, tone.copy(PINK_DEEP).lerp(PINK_PALE, rand() * rand() * 1.4));
      index += 1;
    }
  }
}

function shifted(skeleton: readonly Branch[], offset: Vector3): Branch[] {
  const move = (point: Vec3): Vec3 => [point[0] + offset.x, point[1] + offset.y, point[2] + offset.z];
  return skeleton.map((branch) => ({ ...branch, from: move(branch.from), to: move(branch.to) }));
}

/**
 * Rừng đào: mỗi chỗ trong `spots` mọc một cây có thân + cành nhiều cấp (gộp một mesh `sakura-trunks`) và chùm hoa là các tấm hoa
 * alpha cắt, quay ngẫu nhiên, bám quanh ngọn cành (một `InstancedMesh` `sakura-blossoms`); giữa tán thưa nên có lỗ trống thấy trời.
 *
 * @remarks Gốc cây ở y = 0 (người gọi đặt nhóm lên mặt đảo); toạ độ x, z theo `spots`.
 */
export function createSakuraGrove(seed: number, spots: readonly BlossomSpot[]): Group {
  const placed = spots.map((spot, index) => shifted(sakuraSkeleton(seed + index * 31, spot.height, spot.crown * 0.66), new Vector3(spot.x, 0, spot.z)));
  const trunks = new Mesh(sharedAsset(`sakura-trunks:${seed}:${spots.length}`, () => trunkGeometry(placed.flat())), new MeshStandardMaterial({ color: TRUNK_COLOR, roughness: 0.95 }));
  trunks.name = "sakura-trunks";
  const trees = placed.map((skeleton, index) => ({ base: new Vector3(spots[index].x, 0, spots[index].z), tips: tipsOf(skeleton) }));
  const blossoms = new InstancedMesh(new PlaneGeometry(1, 1), blossomMaterial(), trees.reduce((sum, tree) => sum + tree.tips.length, 0) * CARDS_PER_TIP);
  const rand = createRandom(seed + 5150);
  placeCards(blossoms, trees, rand);
  blossoms.userData.total = blossoms.count;
  blossoms.name = "sakura-blossoms";
  blossoms.frustumCulled = false;
  const group = new Group();
  group.name = "sakura-grove";
  group.add(trunks, blossoms);
  return group;
}

const SAKURA_MIN_FRACTION = 0.5;

/** Số tấm hoa hiện theo mật độ hạt: giữ ít nhất nửa để tán cây không trơ cành. */
export function setSakuraDensity(grove: Group, particleDensity: number): void {
  const blossoms = grove.getObjectByName("sakura-blossoms") as InstancedMesh;
  const total = blossoms.userData.total as number;
  blossoms.count = Math.round(total * (SAKURA_MIN_FRACTION + (1 - SAKURA_MIN_FRACTION) * Math.min(1, Math.max(0, particleDensity))));
}
