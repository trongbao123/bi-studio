import { Group, Mesh, type BufferGeometry, type Material } from "three";
import { createRandom } from "@/lib/scene3d/random";
import type { XianxiaActor } from "@/lib/scene3d/xianxia/actor";
import { createPathTrack, flightPoint, type FlightPath, type PathMix, type Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import { makeBodyGeometry, makeEmberGeometry, makeTailGeometry, makeTrailGeometry, makeWingGeometry, MIN_TRAIL_POINTS } from "@/lib/scene3d/xianxia/phoenix-geometry";
import {
  makeBladeFireMaterial,
  makeBodyFireMaterial,
  makeEmberMaterial,
  makeFireUniforms,
  makeRibbonMaterial,
  makeWingFireMaterial,
} from "@/lib/scene3d/xianxia/phoenix-materials";
import type { RenderQuality } from "@/lib/scene3d/xianxia/quality";

export type PhoenixPose = { position: Vec3; heading: number; wingAngle: number };

export const PHOENIX_TRAIL = 64;
export const TRAIL_STEP_SEC = 1 / 30;

const BODY_SCALE = 1.7;
const WING_LIMIT = 1.1;
const WING_STROKE_HZ = 1.6;
const WING_DOWNSTROKE_SKEW = 0.07;
const WING_TIP_LAG_SEC = 0.09;
const HEADING_PROBE_SEC = 0.02;
const ATTITUDE_PROBE_SEC = 0.15;
const BANK_PER_RAD_SEC = 0.9;
const BANK_LIMIT = 0.55;
const PITCH_LIMIT = 0.5;
const EMBER_CAPACITY = 150;
const EMBER_LIFE_SEC = 3.2;
const EMBER_SPREAD = 1.5;
const EMBER_FALL_SPEED = 0.6;
const EMBER_FALL_ACCEL = 0.14;
const EMBER_DRIFT = 0.5;
const VEC3_STRIDE = 3;
const VERTICES_PER_POINT = 2;
const EMBER_VERTICES = 4;
const INDICES_PER_SEGMENT = 6;

/** Hướng trung bình của `count` hướng bay đầu tiên: trộn vector đơn vị rồi lấy `atan2`, nên quanh ±π không bị kéo về 0. */
export function blendHeading(entries: ReadonlyArray<{ heading: number; weight: number }>, count: number = entries.length): number {
  let sine = 0;
  let cosine = 0;
  for (let index = 0; index < count; index++) {
    const entry = entries[index];
    sine += entry.weight * Math.sin(entry.heading);
    cosine += entry.weight * Math.cos(entry.heading);
  }
  return Math.atan2(sine, cosine);
}

function wingAngleAt(tSec: number): number {
  const phase = 2 * Math.PI * WING_STROKE_HZ * tSec;
  return WING_LIMIT * ((1 - WING_DOWNSTROKE_SKEW) * Math.sin(phase) + WING_DOWNSTROKE_SKEW * Math.sin(2 * phase + 0.8));
}

function headingOf(path: FlightPath, tSec: number): number {
  const behind = flightPoint(path, tSec - HEADING_PROBE_SEC);
  const ahead = flightPoint(path, tSec + HEADING_PROBE_SEC);
  return Math.atan2(ahead[0] - behind[0], ahead[2] - behind[2]);
}

/**
 * Tư thế phượng trên đường bay tại thời điểm tuyệt đối `tSec`; tất định.
 *
 * @returns `heading` là góc quanh trục Y tính từ +z về +x (hướng vi phân của `position` trên mặt phẳng ngang); `wingAngle` là góc vỗ cánh (rad).
 */
export function phoenixPose(path: FlightPath, tSec: number): PhoenixPose {
  return { position: flightPoint(path, tSec), heading: headingOf(path, tSec), wingAngle: wingAngleAt(tSec) };
}

type MixLeaf = { path: FlightPath; weight: number; heading: number };

/** Danh sách lá (đường đơn + trọng số) của một PathMix đã làm phẳng; đối tượng lá được dùng lại giữa các khung. */
type LeafBuffer = { items: MixLeaf[]; count: number };

function addLeaf(buffer: LeafBuffer, path: FlightPath, weight: number): void {
  if (buffer.count === buffer.items.length) buffer.items.push({ path, weight, heading: 0 });
  const leaf = buffer.items[buffer.count];
  leaf.path = path;
  leaf.weight = weight;
  buffer.count++;
}

/** Làm phẳng `mix` (lồng đệ quy) vào `buffer`, trọng số đã nhân dồn. */
function gatherLeaves(mix: PathMix, scale: number, buffer: LeafBuffer): void {
  for (const entry of mix) {
    const weight = entry.weight * scale;
    if ("mix" in entry) gatherLeaves(entry.mix, weight, buffer);
    else addLeaf(buffer, entry.path, weight);
  }
}

/** Tư thế trộn có trọng số ghi vào `out`: vị trí cộng tuyến tính, hướng trộn bằng `blendHeading`, góc cánh chỉ phụ thuộc t. */
function mixedPose(leaves: LeafBuffer, tSec: number, out: PhoenixPose): PhoenixPose {
  out.position.fill(0);
  for (let index = 0; index < leaves.count; index++) {
    const leaf = leaves.items[index];
    const point = flightPoint(leaf.path, tSec);
    for (let axis = 0; axis < VEC3_STRIDE; axis++) out.position[axis] += point[axis] * leaf.weight;
    leaf.heading = headingOf(leaf.path, tSec);
  }
  out.heading = blendHeading(leaves.items, leaves.count);
  out.wingAngle = wingAngleAt(tSec);
  return out;
}

function mixedPosition(leaves: LeafBuffer, tSec: number, out: Vec3): Vec3 {
  out.fill(0);
  for (let index = 0; index < leaves.count; index++) {
    const leaf = leaves.items[index];
    const point = flightPoint(leaf.path, tSec);
    for (let axis = 0; axis < VEC3_STRIDE; axis++) out[axis] += point[axis] * leaf.weight;
  }
  return out;
}

function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

function clamp(value: number, limit: number): number {
  return Math.min(limit, Math.max(-limit, value));
}

type PhoenixRig = {
  root: Group;
  body: Group;
  trail: Mesh;
  embers: Mesh;
  uniforms: ReturnType<typeof makeFireUniforms>;
  ribbonCount: { value: number };
  trailPoints: number;
  trailCapacity: number;
  emberCount: number;
  emberSeeds: Float32Array;
  geometries: BufferGeometry[];
  materials: Material[];
  head: Vec3;
  scratch: Vec3;
  leaves: LeafBuffer;
  nowPose: PhoenixPose;
  beforePose: PhoenixPose;
};

function attribute(geometry: BufferGeometry, name: string): Float32Array {
  return geometry.getAttribute(name).array as Float32Array;
}

function writeTrail(rig: PhoenixRig, tSec: number): void {
  const geometry = rig.trail.geometry;
  const positions = attribute(geometry, "position");
  const tangents = attribute(geometry, "aTangent");
  const count = rig.trailPoints;
  for (let point = 0; point < count; point++) {
    const here = mixedPosition(rig.leaves, tSec - point * TRAIL_STEP_SEC, rig.scratch);
    for (let side = 0; side < VERTICES_PER_POINT; side++) positions.set(here, VEC3_STRIDE * (VERTICES_PER_POINT * point + side));
  }
  for (let point = 0; point < count; point++) {
    const ahead = VEC3_STRIDE * VERTICES_PER_POINT * Math.max(0, point - 1);
    const behind = VEC3_STRIDE * VERTICES_PER_POINT * Math.min(count - 1, point + 1);
    for (let side = 0; side < VERTICES_PER_POINT; side++) {
      const slot = VEC3_STRIDE * (VERTICES_PER_POINT * point + side);
      for (let axis = 0; axis < VEC3_STRIDE; axis++) tangents[slot + axis] = positions[ahead + axis] - positions[behind + axis];
    }
  }
  geometry.getAttribute("position").needsUpdate = true;
  geometry.getAttribute("aTangent").needsUpdate = true;
  geometry.setDrawRange(0, INDICES_PER_SEGMENT * (count - 1));
  rig.ribbonCount.value = count;
}

function emberHash(ember: number, cycle: number, salt: number): number {
  const raw = Math.sin(ember * 127.1 + cycle * 311.7 + salt * 74.7) * 43758.5453;
  return raw - Math.floor(raw);
}

function writeEmbers(rig: PhoenixRig, tSec: number): void {
  const geometry = rig.embers.geometry;
  const positions = attribute(geometry, "position");
  const ages = attribute(geometry, "aAge");
  for (let ember = 0; ember < rig.emberCount; ember++) {
    const phase = tSec / EMBER_LIFE_SEC + rig.emberSeeds[ember];
    const cycle = Math.floor(phase);
    const life = phase - cycle;
    const age = life * EMBER_LIFE_SEC;
    const origin = mixedPosition(rig.leaves, tSec - age, rig.scratch);
    const fall = EMBER_FALL_SPEED * age + EMBER_FALL_ACCEL * age * age;
    const x = origin[0] + (emberHash(ember, cycle, 1) - 0.5) * 2 * EMBER_SPREAD + EMBER_DRIFT * Math.sin(age * 1.7 + ember) * life;
    const y = origin[1] + (emberHash(ember, cycle, 2) - 0.3) * 0.8 - fall;
    const z = origin[2] + (emberHash(ember, cycle, 3) - 0.5) * 2 * EMBER_SPREAD + EMBER_DRIFT * Math.cos(age * 1.3 + ember) * life;
    for (let corner = 0; corner < EMBER_VERTICES; corner++) {
      const vertex = EMBER_VERTICES * ember + corner;
      positions[VEC3_STRIDE * vertex] = x;
      positions[VEC3_STRIDE * vertex + 1] = y;
      positions[VEC3_STRIDE * vertex + 2] = z;
      ages[vertex] = life;
    }
  }
  geometry.getAttribute("position").needsUpdate = true;
  geometry.getAttribute("aAge").needsUpdate = true;
  geometry.setDrawRange(0, INDICES_PER_SEGMENT * rig.emberCount);
}

/** Đặt thân theo vị trí/hướng, nghiêng người theo tốc độ đổi hướng và độ dốc bay. */
function poseBody(rig: PhoenixRig, now: PhoenixPose, before: PhoenixPose): void {
  const turnRate = wrapAngle(now.heading - before.heading) / ATTITUDE_PROBE_SEC;
  const horizontal = Math.hypot(now.position[0] - before.position[0], now.position[2] - before.position[2]);
  const climb = Math.atan2(now.position[1] - before.position[1], Math.max(horizontal, 1e-6));
  rig.body.position.set(...now.position);
  rig.body.scale.setScalar(BODY_SCALE);
  rig.body.rotation.set(-clamp(climb, PITCH_LIMIT), now.heading, -clamp(turnRate * BANK_PER_RAD_SEC, BANK_LIMIT), "YXZ");
}

function buildRig(trailLength: number): PhoenixRig {
  if (!Number.isInteger(trailLength) || trailLength < MIN_TRAIL_POINTS) throw new Error(`createPhoenix: trailLength cần là số nguyên >= ${MIN_TRAIL_POINTS}, nhận ${trailLength}`);
  const uniforms = makeFireUniforms();
  const bodyMaterial = makeBodyFireMaterial(uniforms);
  const wingMaterial = makeWingFireMaterial(uniforms);
  const bladeMaterial = makeBladeFireMaterial(uniforms);
  const ribbonMaterial = makeRibbonMaterial(uniforms);
  const emberMaterial = makeEmberMaterial(uniforms);
  const bodyGeometry = makeBodyGeometry();
  const wingGeometry = makeWingGeometry();
  const tailGeometry = makeTailGeometry();
  const trailGeometry = makeTrailGeometry(trailLength);
  const rand = createRandom(11);
  const emberSeeds = Float32Array.from({ length: EMBER_CAPACITY }, () => rand());
  const emberGeometry = makeEmberGeometry(EMBER_CAPACITY, emberSeeds);

  const wingRight = new Mesh(wingGeometry, wingMaterial);
  const wingLeft = new Mesh(wingGeometry, wingMaterial);
  wingLeft.scale.x = -1;
  const tail = new Mesh(tailGeometry, bladeMaterial);
  const body = new Group();
  body.name = "phoenix-body";
  body.add(new Mesh(bodyGeometry, bodyMaterial), wingRight, wingLeft, tail);
  const trail = new Mesh(trailGeometry, ribbonMaterial);
  trail.name = "phoenix-trail";
  const embers = new Mesh(emberGeometry, emberMaterial);
  embers.name = "phoenix-embers";
  const root = new Group();
  root.name = "phoenix";
  root.add(body, trail, embers);
  root.traverse((node) => {
    node.frustumCulled = false;
  });
  [wingRight, wingLeft, tail].forEach((mesh) => (mesh.renderOrder = 2));
  trail.renderOrder = 1;
  embers.renderOrder = 3;

  return {
    root,
    body,
    trail,
    embers,
    uniforms,
    ribbonCount: ribbonMaterial.uniforms.uCount,
    trailPoints: trailLength,
    trailCapacity: trailLength,
    emberCount: EMBER_CAPACITY,
    emberSeeds,
    geometries: [bodyGeometry, wingGeometry, tailGeometry, trailGeometry, emberGeometry],
    materials: [bodyMaterial, wingMaterial, bladeMaterial, ribbonMaterial, emberMaterial],
    head: [0, 0, 0],
    scratch: [0, 0, 0],
    leaves: { items: [], count: 0 },
    nowPose: { position: [0, 0, 0], heading: 0, wingAngle: 0 },
    beforePose: { position: [0, 0, 0], heading: 0, wingAngle: 0 },
  };
}

type PhoenixOptions = { path: FlightPath; trailLength?: number };

function renderFrame(rig: PhoenixRig, mix: PathMix, tSec: number): void {
  rig.leaves.count = 0;
  gatherLeaves(mix, 1, rig.leaves);
  const now = mixedPose(rig.leaves, tSec, rig.nowPose);
  const before = mixedPose(rig.leaves, tSec - ATTITUDE_PROBE_SEC, rig.beforePose);
  rig.head = now.position;
  rig.uniforms.uTime.value = tSec;
  rig.uniforms.uFlap.value = now.wingAngle;
  rig.uniforms.uFlapLag.value = wingAngleAt(tSec - WING_TIP_LAG_SEC);
  poseBody(rig, now, before);
  writeTrail(rig, tSec);
  writeEmbers(rig, tSec);
}

/**
 * Phượng hoàng lửa: thân, hai cánh lông vũ vỗ trong vertex shader (vàng → cam → đỏ, mép phát sáng), bó lông đuôi lắc,
 * dải vệt đuôi dài mờ dần và hạt lửa rơi.
 *
 * @remarks Vệt đuôi và hạt lửa tính thuần từ `t` (không giữ lịch sử) nên xuất phim nhảy tới khung bất kỳ vẫn giống hệt.
 * `setQuality` đổi số điểm vệt theo `actorDetail` và số hạt theo `particleDensity`.
 */
export function createPhoenix(opts: PhoenixOptions): XianxiaActor {
  const rig = buildRig(opts.trailLength ?? PHOENIX_TRAIL);
  const track = createPathTrack(opts.path);
  renderFrame(rig, track.sample(0), 0);

  return {
    object: rig.root,
    update: (tSec) => renderFrame(rig, track.sample(tSec), tSec),
    setPath: (path, blendSec) => track.set(path, blendSec),
    setQuality(quality: RenderQuality) {
      rig.trailPoints = Math.min(rig.trailCapacity, Math.max(MIN_TRAIL_POINTS, Math.round(rig.trailCapacity * quality.actorDetail)));
      rig.emberCount = Math.min(EMBER_CAPACITY, Math.max(0, Math.round(EMBER_CAPACITY * quality.particleDensity)));
    },
    headPosition: () => [...rig.head],
    dispose() {
      rig.geometries.forEach((geometry) => geometry.dispose());
      rig.materials.forEach((material) => material.dispose());
    },
  };
}
