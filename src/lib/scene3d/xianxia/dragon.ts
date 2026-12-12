import { DynamicDrawUsage, Group, InstancedMesh, Matrix4, Vector3, type BufferGeometry, type Material, type ShaderMaterial } from "three";
import type { XianxiaActor } from "@/lib/scene3d/xianxia/actor";
import { makeBarrelGeometry } from "@/lib/scene3d/xianxia/dragon-geometry";
import { animateHead, buildHead, type HeadParts, type Registry } from "@/lib/scene3d/xianxia/dragon-head";
import { createDorsalFin, type DorsalFin } from "@/lib/scene3d/xianxia/dragon-fins";
import { buildLimbs, poseLimbs, type Limbs } from "@/lib/scene3d/xianxia/dragon-limbs";
import { makeFinMaterial, makeScaleMaterial } from "@/lib/scene3d/xianxia/dragon-materials";
import { bodyRadiusAt, SEGMENT_HALF_NODES, type Frames, type SpinePose } from "@/lib/scene3d/xianxia/dragon-shape";
import { createPathTrack, type FlightPath, type PathMix, type Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import { accumulateSpine, mixHead, type SpineBuffers } from "@/lib/scene3d/xianxia/spine-mix";
import { applyBodyWave, computeFrames, resolveUp, type WaveShape } from "@/lib/scene3d/xianxia/spine-frames";
import type { RenderQuality } from "@/lib/scene3d/xianxia/quality";

export const DRAGON_SEGMENTS = 96;
export const DRAGON_SPACING = 0.3;

const MIN_VISIBLE_SEGMENTS = 24;
const BODY_WIDTH_RATIO = 1.05;
const BODY_HEIGHT_RATIO = 0.92;
const BODY_WAVE: WaveShape = { amplitude: 0.8, rampLength: 7, radPerUnit: 0.57, radPerSec: 2.4 };
const VEC3_STRIDE = 3;
const HEAD_FORWARD_OFFSET = 0.75;
const HEAD_BACK_NODES = 3;
const EPSILON = 1e-9;

function makeInstanced(geometry: BufferGeometry, material: Material, capacity: number, name: string): InstancedMesh {
  const mesh = new InstancedMesh(geometry, material, capacity);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  return mesh;
}

function disposeAll(registry: Registry): void {
  new Set(registry.geometries).forEach((geometry) => geometry.dispose());
  new Set(registry.materials).forEach((material) => material.dispose());
  registry.instanced.forEach((mesh) => mesh.dispose());
}

type DragonRig = {
  capacity: number;
  baseSpacing: number;
  visible: number;
  body: InstancedMesh;
  dorsal: DorsalFin;
  head: HeadParts;
  limbs: Limbs;
  limbsRoot: Group;
  scaleMaterial: ShaderMaterial;
  pose: SpinePose;
  spine: SpineBuffers;
  headPoint: Vec3;
};

const scratch = { basis: new Matrix4(), scale: new Vector3(), side: new Vector3(), up: new Vector3(), fallbackUp: new Vector3(), forward: new Vector3() };

function visibleSpacing(rig: DragonRig): number {
  return (rig.baseSpacing * (rig.capacity - 1)) / Math.max(1, rig.visible - 1);
}

function placeBodySegment(rig: DragonRig, node: number): void {
  const { spine, frames } = rig.pose;
  const radius = bodyRadiusAt(node / Math.max(1, rig.visible - 1));
  const offset = VEC3_STRIDE * node;
  scratch.basis.makeBasis(scratch.side.fromArray(frames.side, offset), scratch.up.fromArray(frames.up, offset), scratch.forward.fromArray(frames.forward, offset));
  scratch.basis.scale(scratch.scale.set(radius * BODY_WIDTH_RATIO, radius * BODY_HEIGHT_RATIO, visibleSpacing(rig) * SEGMENT_HALF_NODES));
  scratch.basis.setPosition(spine[offset], spine[offset + 1], spine[offset + 2]);
  rig.body.setMatrixAt(node, scratch.basis);
}

function placeHead(rig: DragonRig, tSec: number): void {
  const { head, pose } = rig;
  const { spine } = pose;
  const behind = VEC3_STRIDE * HEAD_BACK_NODES;
  const forward = scratch.forward.set(spine[0] - spine[behind], spine[1] - spine[behind + 1], spine[2] - spine[behind + 2]);
  if (forward.lengthSq() > EPSILON) forward.normalize();
  else forward.fromArray(pose.frames.forward, 0);
  const up = resolveUp(forward, scratch.fallbackUp.fromArray(pose.frames.up, 0), scratch.up);
  scratch.side.crossVectors(up, forward);
  scratch.basis.makeBasis(scratch.side, up, forward);
  head.group.quaternion.setFromRotationMatrix(scratch.basis);
  head.group.position.set(spine[0], spine[1], spine[2]).addScaledVector(forward, HEAD_FORWARD_OFFSET);
  animateHead(head, tSec);
}

/** Dựng toàn bộ thân, vây, chân và đầu cho khung t; trả vị trí đầu chính xác. */
function poseDragon(rig: DragonRig, mix: PathMix, tSec: number): Vec3 {
  const spacing = visibleSpacing(rig);
  const { spine, frames } = rig.pose;
  spine.fill(0);
  accumulateSpine(mix, { tSec, segments: rig.visible, spacing }, rig.spine, 1);
  const exactHead = mixHead(mix, tSec, 1, rig.headPoint.fill(0) as Vec3);
  spine.set(exactHead, 0);
  computeFrames(spine, rig.visible, frames);
  applyBodyWave(spine, { count: rig.visible, spacing, tSec, shape: BODY_WAVE }, frames);
  computeFrames(spine, rig.visible, frames);
  rig.pose.visible = rig.visible;
  for (let node = 0; node < rig.visible; node++) placeBodySegment(rig, node);
  rig.body.instanceMatrix.needsUpdate = true;
  rig.dorsal.update(rig.pose, spacing, tSec);
  poseLimbs(rig.limbs, rig.pose, tSec);
  rig.scaleMaterial.uniforms.uTime.value = tSec;
  placeHead(rig, tSec);
  return exactHead;
}

type DragonOptions = { path: FlightPath; segments?: number; spacing?: number };

function buildRig(capacity: number, baseSpacing: number, registry: Registry): DragonRig {
  const scaleMaterial = makeScaleMaterial(capacity, baseSpacing);
  const segmentGeometry = makeBarrelGeometry();
  const dorsalMaterial = makeFinMaterial(1);
  registry.geometries.push(segmentGeometry);
  registry.materials.push(scaleMaterial, dorsalMaterial);
  const body = makeInstanced(segmentGeometry, scaleMaterial, capacity, "dragon-body");
  registry.instanced.push(body);
  const frames: Frames = { forward: new Float64Array(VEC3_STRIDE * capacity), up: new Float64Array(VEC3_STRIDE * capacity), side: new Float64Array(VEC3_STRIDE * capacity) };
  const built = buildLimbs(registry);
  const spine: SpineBuffers = { total: new Float64Array(VEC3_STRIDE * capacity), part: new Float32Array(VEC3_STRIDE * capacity) };
  return {
    capacity,
    baseSpacing,
    visible: capacity,
    body,
    dorsal: createDorsalFin(capacity, dorsalMaterial, registry),
    head: buildHead(scaleMaterial, registry),
    limbs: built.limbs,
    limbsRoot: built.parent,
    scaleMaterial,
    pose: { spine: spine.total, frames, visible: capacity },
    spine,
    headPoint: [0, 0, 0],
  };
}

/**
 * Rồng thủ tục: thân InstancedMesh theo xương sống, vây lưng liền, vây ngực, bốn chân, chùm vây đuôi, đầu có sừng/râu/răng/mắt phát sáng.
 *
 * @remarks Đổi đường (`setPath`) trộn xương sống theo `PathTrack` nên đầu rồng không nhảy vị trí;
 * `setQuality` chỉ đổi số đốt hiển thị, giữ nguyên chiều dài thân.
 */
export function createDragon(opts: DragonOptions): XianxiaActor {
  const registry: Registry = { geometries: [], materials: [], instanced: [] };
  const rig = buildRig(opts.segments ?? DRAGON_SEGMENTS, opts.spacing ?? DRAGON_SPACING, registry);
  const object = new Group();
  object.name = "dragon";
  object.add(rig.body, rig.dorsal.mesh, rig.limbsRoot, rig.head.group);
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
      disposeAll(registry);
    },
  };
}
