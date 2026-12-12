import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  type Material,
} from "three";
import type { XianxiaActor } from "@/lib/scene3d/xianxia/actor";
import {
  createPathTrack,
  dragonSpine,
  flightPoint,
  type FlightPath,
  type PathMix,
  type Vec3,
} from "@/lib/scene3d/xianxia/flight-path";
import type { RenderQuality } from "@/lib/scene3d/xianxia/quality";
import { DRAGON_SCALE_FRAGMENT, DRAGON_SCALE_VERTEX } from "@/lib/scene3d/xianxia/shaders/dragon-scales.glsl";

export const DRAGON_SEGMENTS = 96;
export const DRAGON_SPACING = 0.35;

const MIN_VISIBLE_SEGMENTS = 24;
const BODY_RADIUS = 0.42;
const SEGMENT_OVERLAP = 0.62;
const BODY_WAVE_AMPLITUDE = 0.35;
const BODY_WAVE_RAMP_LENGTH = 7;
const BODY_WAVE_RAD_PER_UNIT = 0.57;
const BODY_WAVE_RAD_PER_SEC = 2.4;
const NECK_MIN_RATIO = 0.78;
const FIN_NODE_STRIDE = 2;
const FIN_FIRST_NODE = 2;
const FIN_HEIGHT_RADII = 3.4;
const FIN_RIBS = 8;
const WHISKER_SEGMENTS = 10;
const WHISKER_THICKNESS = 0.018;
const PALETTE = { deep: 0x123a99, mid: 0x2f7bff, cyan: 0x62e6ff, ice: 0xe2f9ff, gold: 0xf6c84c } as const;
const WHISKER_SPECS = [
  { side: 1, reach: 1, phase: 0 }, { side: -1, reach: 1, phase: 1.7 },
  { side: 1, reach: 0.55, phase: 3.1 }, { side: -1, reach: 0.55, phase: 4.4 },
] as const;
const VEC3_STRIDE = 3;
const HEAD_FORWARD_OFFSET = 0.18;
const WORLD_UP = new Vector3(0, 1, 0);

type Frames = { forward: Float64Array; up: Float64Array; side: Float64Array };

const EPSILON = 1e-9;
const DEFAULT_FORWARD = new Vector3(0, 0, 1);
const SIDE_AXIS_FALLBACK = new Vector3(1, 0, 0);

type SpineBuffers = { total: Float64Array; part: Float32Array };

/** Cộng xương sống có trọng số của từng phần tử vào `buffers.total`; lồng đệ quy, không cấp phát. */
function accumulateSpine(mix: PathMix, spineSpec: SpineSpec, buffers: SpineBuffers, scale: number): void {
  const { tSec, segments, spacing } = spineSpec;
  for (const entry of mix) {
    const weight = entry.weight * scale;
    if ("mix" in entry) {
      accumulateSpine(entry.mix, spineSpec, buffers, weight);
      continue;
    }
    dragonSpine(entry.path, tSec, buffers.part, spacing);
    for (let index = 0; index < VEC3_STRIDE * segments; index++) buffers.total[index] += buffers.part[index] * weight;
  }
}

type SpineSpec = { tSec: number; segments: number; spacing: number };

function mixHead(mix: PathMix, tSec: number, scale: number, head: Vec3): Vec3 {
  for (const entry of mix) {
    const weight = entry.weight * scale;
    if ("mix" in entry) {
      mixHead(entry.mix, tSec, weight, head);
      continue;
    }
    const point = flightPoint(entry.path, tSec);
    for (let axis = 0; axis < VEC3_STRIDE; axis++) head[axis] += point[axis] * weight;
  }
  return head;
}

const [frameForward, frameUp, frameSide, previousForward, previousUp] = Array.from({ length: 5 }, () => new Vector3());

function rejectFromForward(candidate: Vector3, forward: Vector3): Vector3 {
  return candidate.addScaledVector(forward, -candidate.dot(forward));
}

/** Hướng lên vuông góc `forward`: ưu tiên trục Y thế giới, rồi hướng lên của nút trước, cuối cùng trục X. */
function resolveUp(forward: Vector3, fallbackUp: Vector3, out: Vector3): Vector3 {
  for (const candidate of [WORLD_UP, fallbackUp, SIDE_AXIS_FALLBACK]) {
    rejectFromForward(out.copy(candidate), forward);
    if (out.lengthSq() > EPSILON) return out.normalize();
  }
  return out.copy(WORLD_UP);
}

/**
 * Hướng tiến, hướng lên và hướng ngang (tay phải: side = up × forward) tại từng đốt.
 *
 * @remarks Khi hướng tiến suy biến (hai nút trùng nhau) hoặc song song trục Y, dùng khung của nút trước làm dự phòng.
 */
function computeFrames(spine: Float64Array, count: number, frames: Frames): void {
  previousForward.copy(DEFAULT_FORWARD);
  previousUp.copy(WORLD_UP);
  for (let node = 0; node < count; node++) {
    const ahead = VEC3_STRIDE * Math.max(0, node - 1);
    const behind = VEC3_STRIDE * Math.min(count - 1, node + 1);
    frameForward.set(spine[ahead] - spine[behind], spine[ahead + 1] - spine[behind + 1], spine[ahead + 2] - spine[behind + 2]);
    if (frameForward.lengthSq() > EPSILON) frameForward.normalize();
    else frameForward.copy(previousForward);
    resolveUp(frameForward, previousUp, frameUp);
    frameSide.crossVectors(frameUp, frameForward);
    frameForward.toArray(frames.forward, VEC3_STRIDE * node);
    frameUp.toArray(frames.up, VEC3_STRIDE * node);
    frameSide.toArray(frames.side, VEC3_STRIDE * node);
    previousForward.copy(frameForward);
    previousUp.copy(frameUp);
  }
}

/** Uốn thân hình sin sang ngang theo quãng đường dọc thân (đơn vị thế giới); biên độ 0 tại đầu. */
function applyBodyWave(spine: Float64Array, wave: { count: number; spacing: number; tSec: number }, frames: Frames): void {
  for (let node = 1; node < wave.count; node++) {
    const distanceAlongBody = node * wave.spacing;
    const ramp = Math.min(1, distanceAlongBody / BODY_WAVE_RAMP_LENGTH);
    const offset = BODY_WAVE_AMPLITUDE * ramp * Math.sin(distanceAlongBody * BODY_WAVE_RAD_PER_UNIT - wave.tSec * BODY_WAVE_RAD_PER_SEC);
    for (let axis = 0; axis < VEC3_STRIDE; axis++) spine[VEC3_STRIDE * node + axis] += frames.side[VEC3_STRIDE * node + axis] * offset;
  }
}

function bodyRadiusAt(fraction: number): number {
  const neck = NECK_MIN_RATIO + (1 - NECK_MIN_RATIO) * Math.min(1, fraction / 0.06);
  return BODY_RADIUS * neck * (0.14 + 0.86 * Math.pow(1 - fraction, 0.9));
}

function finHeightAt(fraction: number, radius: number): number {
  const crest = 1 + 0.9 * Math.exp(-Math.pow((fraction - 0.16) / 0.14, 2));
  return radius * FIN_HEIGHT_RADII * crest * Math.pow(1 - fraction, 0.55);
}

function makeScaleMaterial(capacity: number, spacing: number): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: DRAGON_SCALE_VERTEX,
    fragmentShader: DRAGON_SCALE_FRAGMENT,
    uniforms: {
      uTime: { value: 0 },
      uCount: { value: capacity },
      uSpacing: { value: spacing },
      uDeep: { value: new Color(PALETTE.deep) },
      uMid: { value: new Color(PALETTE.mid) },
      uCyan: { value: new Color(PALETTE.cyan) },
      uIce: { value: new Color(PALETTE.ice) },
      uGold: { value: new Color(PALETTE.gold) },
    },
  });
}

/** Quạt vây bán trong suốt nằm trên mặt phẳng y–z: gốc vàng ấm đục, mép cyan nhạt mờ dần. */
function makeFinGeometry(): BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const rows = [
    { lift: 0, color: new Color(PALETTE.gold), alpha: 0.85 },
    { lift: 0.55, color: new Color(PALETTE.cyan), alpha: 0.5 },
    { lift: 1, color: new Color(PALETTE.ice), alpha: 0.12 },
  ];
  for (let rib = 0; rib < FIN_RIBS; rib++) {
    const along = rib / (FIN_RIBS - 1);
    const height = 0.55 + 0.45 * Math.sin(Math.PI * along);
    const rootZ = 0.5 - along;
    const ribShade = rib % 2 === 0 ? 1 : 0.82;
    for (const row of rows) {
      positions.push(0, row.lift * height, rootZ - 0.45 * height * row.lift);
      colors.push(row.color.r * ribShade, row.color.g * ribShade, row.color.b * ribShade, row.alpha);
    }
  }
  const rowCount = rows.length;
  for (let first = 0; first < (FIN_RIBS - 1) * rowCount; first++) {
    if ((first + 1) % rowCount === 0) continue;
    const next = first + rowCount;
    indices.push(first, first + 1, next, next, first + 1, next + 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(colors), 4));
  geometry.setIndex(indices);
  return geometry;
}

function makeInstanced(geometry: BufferGeometry, material: Material, capacity: number, name: string): InstancedMesh {
  const mesh = new InstancedMesh(geometry, material, capacity);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  return mesh;
}

type HeadParts = { group: Group; whiskers: InstancedMesh; eyeGlow: MeshBasicMaterial; jaw: Mesh };

type EllipsoidSpec = { geometry: BufferGeometry; material: Material; at: Vec3; size: Vec3 };

function addEllipsoid(group: Group, spec: EllipsoidSpec): Mesh {
  const mesh = new Mesh(spec.geometry, spec.material);
  mesh.position.set(...spec.at);
  mesh.scale.set(...spec.size);
  group.add(mesh);
  return mesh;
}

function addHorns(group: Group, material: Material, geometries: BufferGeometry[]): void {
  const hornGeometry = new ConeGeometry(0.075, 1.0, 10);
  hornGeometry.translate(0, 0.5, 0);
  geometries.push(hornGeometry);
  for (const side of [1, -1]) {
    const horn = new Mesh(hornGeometry, material);
    horn.position.set(side * 0.2, 0.36, -0.1);
    horn.rotation.set(-1.05, 0, -side * 0.38);
    group.add(horn);
  }
}

function addEyes(group: Group, geometries: BufferGeometry[], materials: Material[]): MeshBasicMaterial {
  const eyeGeometry = new SphereGeometry(1, 12, 8);
  const eyeMaterial = new MeshBasicMaterial({ color: PALETTE.cyan });
  const glowMaterial = new MeshBasicMaterial({ color: PALETTE.cyan, transparent: true, opacity: 0.4, blending: AdditiveBlending, depthWrite: false });
  geometries.push(eyeGeometry);
  materials.push(eyeMaterial, glowMaterial);
  for (const side of [1, -1]) {
    addEllipsoid(group, { geometry: eyeGeometry, material: eyeMaterial, at: [side * 0.3, 0.14, 0.5], size: [0.085, 0.085, 0.085] });
    addEllipsoid(group, { geometry: eyeGeometry, material: glowMaterial, at: [side * 0.3, 0.14, 0.5], size: [0.2, 0.2, 0.2] });
  }
  return glowMaterial;
}

function buildHead(scaleMaterial: ShaderMaterial, geometries: BufferGeometry[], materials: Material[]): HeadParts {
  const group = new Group();
  group.name = "dragon-head";
  const blob = new SphereGeometry(1, 24, 16);
  const goldMaterial = new MeshBasicMaterial({ color: PALETTE.gold });
  const whiskerGeometry = new CylinderGeometry(1, 1, 1, 5, 1, true);
  whiskerGeometry.rotateX(Math.PI / 2);
  geometries.push(blob, whiskerGeometry);
  materials.push(goldMaterial);
  addEllipsoid(group, { geometry: blob, material: scaleMaterial, at: [0, 0, 0.1], size: [0.5, 0.42, 0.72] });
  addEllipsoid(group, { geometry: blob, material: scaleMaterial, at: [0, -0.04, 0.82], size: [0.31, 0.25, 0.62] });
  const jaw = addEllipsoid(group, { geometry: blob, material: scaleMaterial, at: [0, -0.27, 0.72], size: [0.27, 0.1, 0.55] });
  for (const side of [1, -1]) {
    addEllipsoid(group, { geometry: blob, material: goldMaterial, at: [side * 0.28, 0.26, 0.42], size: [0.16, 0.06, 0.2] });
  }
  addHorns(group, goldMaterial, geometries);
  const eyeGlow = addEyes(group, geometries, materials);
  const whiskers = makeInstanced(whiskerGeometry, goldMaterial, WHISKER_SPECS.length * WHISKER_SEGMENTS, "dragon-whiskers");
  group.add(whiskers);
  return { group, whiskers, eyeGlow, jaw };
}

function whiskerPoint(spec: (typeof WHISKER_SPECS)[number], progress: number, tSec: number, out: Vector3): Vector3 {
  const flutter = tSec * 2.1 + spec.phase;
  const x = spec.side * (0.2 + 1.2 * spec.reach * progress * (1 - 0.3 * progress)) + 0.22 * progress * Math.sin(flutter - progress * 4);
  const y = -0.08 + 0.55 * spec.reach * Math.sin(Math.PI * progress) + 0.28 * progress * Math.sin(flutter * 1.2 - progress * 5);
  const z = 0.95 + spec.reach * (1.1 * progress - 4.6 * progress * progress);
  return out.set(x, y, z);
}

const whiskerSegment = new Object3D();
const whiskerFrom = new Vector3();
const whiskerTo = new Vector3();

function updateWhiskers(whiskers: InstancedMesh, tSec: number): void {
  WHISKER_SPECS.forEach((spec, whisker) => {
    whiskerPoint(spec, 0, tSec, whiskerFrom);
    for (let step = 1; step <= WHISKER_SEGMENTS; step++) {
      whiskerPoint(spec, step / WHISKER_SEGMENTS, tSec, whiskerTo);
      const taper = 1 - 0.7 * (step / WHISKER_SEGMENTS);
      whiskerSegment.position.copy(whiskerFrom).add(whiskerTo).multiplyScalar(0.5);
      whiskerSegment.lookAt(whiskerTo);
      whiskerSegment.scale.set(WHISKER_THICKNESS * taper, WHISKER_THICKNESS * taper, whiskerFrom.distanceTo(whiskerTo));
      whiskerSegment.updateMatrix();
      whiskers.setMatrixAt(whisker * WHISKER_SEGMENTS + step - 1, whiskerSegment.matrix);
      whiskerFrom.copy(whiskerTo);
    }
  });
  whiskers.instanceMatrix.needsUpdate = true;
}

function disposeAll(geometries: Set<BufferGeometry>, materials: Set<Material>): void {
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
}

type DragonRig = {
  capacity: number;
  baseSpacing: number;
  visible: number;
  body: InstancedMesh;
  fins: InstancedMesh;
  head: HeadParts;
  scaleMaterial: ShaderMaterial;
  frames: Frames;
  spine: SpineBuffers;
  headPoint: Vec3;
};

const scratch = { basis: new Matrix4(), scale: new Vector3(), side: new Vector3(), up: new Vector3(), fallbackUp: new Vector3(), forward: new Vector3() };

function visibleSpacing(rig: DragonRig): number {
  return (rig.baseSpacing * (rig.capacity - 1)) / Math.max(1, rig.visible - 1);
}

function setNodeBasis(rig: DragonRig, node: number): void {
  const offset = VEC3_STRIDE * node;
  scratch.basis.makeBasis(
    scratch.side.fromArray(rig.frames.side, offset),
    scratch.up.fromArray(rig.frames.up, offset),
    scratch.forward.fromArray(rig.frames.forward, offset),
  );
}

function placeBodySegment(rig: DragonRig, spine: Float64Array, node: number): void {
  const radius = bodyRadiusAt(node / Math.max(1, rig.visible - 1));
  setNodeBasis(rig, node);
  scratch.basis.scale(scratch.scale.set(radius, radius, visibleSpacing(rig) * SEGMENT_OVERLAP));
  scratch.basis.setPosition(spine[VEC3_STRIDE * node], spine[VEC3_STRIDE * node + 1], spine[VEC3_STRIDE * node + 2]);
  rig.body.setMatrixAt(node, scratch.basis);
}

function placeFin(rig: DragonRig, spine: Float64Array, node: number, tSec: number): void {
  const fraction = node / Math.max(1, rig.visible - 1);
  const radius = bodyRadiusAt(fraction);
  const flutter = 1 + 0.1 * Math.sin(tSec * 3 + node * 0.45);
  const height = finHeightAt(fraction, radius) * flutter;
  setNodeBasis(rig, node);
  scratch.basis.scale(scratch.scale.set(1, height, visibleSpacing(rig) * FIN_NODE_STRIDE * 1.5));
  const lift = radius * 0.85;
  const offset = VEC3_STRIDE * node;
  const { up } = rig.frames;
  scratch.basis.setPosition(spine[offset] + up[offset] * lift, spine[offset + 1] + up[offset + 1] * lift, spine[offset + 2] + up[offset + 2] * lift);
  rig.fins.setMatrixAt((node - FIN_FIRST_NODE) / FIN_NODE_STRIDE, scratch.basis);
}

function placeHead(rig: DragonRig, spine: Float64Array, tSec: number): void {
  const { head } = rig;
  const forward = scratch.forward.set(spine[0] - spine[9], spine[1] - spine[10], spine[2] - spine[11]);
  if (forward.lengthSq() > EPSILON) forward.normalize();
  else forward.fromArray(rig.frames.forward, 0);
  const up = resolveUp(forward, scratch.fallbackUp.fromArray(rig.frames.up, 0), scratch.up);
  scratch.side.crossVectors(up, forward);
  scratch.basis.makeBasis(scratch.side, up, forward);
  head.group.quaternion.setFromRotationMatrix(scratch.basis);
  head.group.position.set(spine[0], spine[1], spine[2]).addScaledVector(forward, HEAD_FORWARD_OFFSET);
  head.jaw.rotation.x = 0.12 + 0.08 * Math.sin(tSec * 1.6);
  head.eyeGlow.opacity = 0.35 + 0.15 * Math.sin(tSec * 2.2);
  updateWhiskers(head.whiskers, tSec);
}

/** Dựng toàn bộ thân, vây và đầu cho khung t; trả vị trí đầu chính xác. */
function poseDragon(rig: DragonRig, mix: PathMix, tSec: number): Vec3 {
  const spacing = visibleSpacing(rig);
  const spine = rig.spine.total;
  spine.fill(0);
  accumulateSpine(mix, { tSec, segments: rig.visible, spacing }, rig.spine, 1);
  const exactHead = mixHead(mix, tSec, 1, rig.headPoint.fill(0) as Vec3);
  spine.set(exactHead, 0);
  computeFrames(spine, rig.visible, rig.frames);
  applyBodyWave(spine, { count: rig.visible, spacing, tSec }, rig.frames);
  computeFrames(spine, rig.visible, rig.frames);
  for (let node = 0; node < rig.visible; node++) placeBodySegment(rig, spine, node);
  let finCount = 0;
  for (let node = FIN_FIRST_NODE; node < rig.visible - 1; node += FIN_NODE_STRIDE, finCount++) placeFin(rig, spine, node, tSec);
  rig.fins.count = finCount;
  rig.body.instanceMatrix.needsUpdate = true;
  rig.fins.instanceMatrix.needsUpdate = true;
  rig.scaleMaterial.uniforms.uTime.value = tSec;
  placeHead(rig, spine, tSec);
  return exactHead;
}

type DragonOptions = { path: FlightPath; segments?: number; spacing?: number };

function buildRig(capacity: number, baseSpacing: number, geometries: BufferGeometry[], materials: Material[]): DragonRig {
  const scaleMaterial = makeScaleMaterial(capacity, baseSpacing);
  const segmentGeometry = new SphereGeometry(1, 14, 10);
  const finGeometry = makeFinGeometry();
  const finMaterial = new MeshBasicMaterial({ vertexColors: true, transparent: true, side: DoubleSide, depthWrite: false });
  geometries.push(segmentGeometry, finGeometry);
  materials.push(scaleMaterial, finMaterial);
  return {
    capacity,
    baseSpacing,
    visible: capacity,
    body: makeInstanced(segmentGeometry, scaleMaterial, capacity, "dragon-body"),
    fins: makeInstanced(finGeometry, finMaterial, Math.ceil(capacity / FIN_NODE_STRIDE), "dragon-fins"),
    head: buildHead(scaleMaterial, geometries, materials),
    scaleMaterial,
    frames: { forward: new Float64Array(VEC3_STRIDE * capacity), up: new Float64Array(VEC3_STRIDE * capacity), side: new Float64Array(VEC3_STRIDE * capacity) },
    spine: { total: new Float64Array(VEC3_STRIDE * capacity), part: new Float32Array(VEC3_STRIDE * capacity) },
    headPoint: [0, 0, 0],
  };
}

/**
 * Rồng thủ tục: thân InstancedMesh theo xương sống, vây lưng, đầu có sừng/râu/mắt phát sáng.
 *
 * @remarks Đổi đường (`setPath`) trộn xương sống theo `PathTrack` nên đầu rồng không nhảy vị trí;
 * `setQuality` chỉ đổi số đốt hiển thị, giữ nguyên chiều dài thân.
 */
export function createDragon(opts: DragonOptions): XianxiaActor {
  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];
  const rig = buildRig(opts.segments ?? DRAGON_SEGMENTS, opts.spacing ?? DRAGON_SPACING, geometries, materials);
  const object = new Group();
  object.name = "dragon";
  object.add(rig.body, rig.fins, rig.head.group);
  const track = createPathTrack(opts.path);
  poseDragon(rig, track.sample(0), 0);

  return {
    object,
    update(tSec) {
      poseDragon(rig, track.sample(tSec), tSec);
    },
    setPath: (path, blendSec) => track.set(path, blendSec),
    setQuality(quality: RenderQuality) {
      rig.visible = Math.min(rig.capacity, Math.max(MIN_VISIBLE_SEGMENTS, Math.round(rig.capacity * quality.actorDetail)));
      rig.body.count = rig.visible;
      rig.spine.part = new Float32Array(rig.spine.part.buffer, 0, VEC3_STRIDE * rig.visible);
      rig.scaleMaterial.uniforms.uCount.value = rig.visible;
      rig.scaleMaterial.uniforms.uSpacing.value = visibleSpacing(rig);
    },
    headPosition: () => [...rig.headPoint],
    dispose() {
      disposeAll(new Set(geometries), new Set(materials));
      rig.body.dispose();
      rig.fins.dispose();
      rig.head.whiskers.dispose();
    },
  };
}
