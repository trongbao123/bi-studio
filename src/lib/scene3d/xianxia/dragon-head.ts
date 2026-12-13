import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Material,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from "three";
import { makeFanGeometry, mergeTubes, smoothPath, taperedTubeGeometry } from "@/lib/scene3d/xianxia/dragon-geometry";
import { makeFinMaterial, makeMetalMaterial } from "@/lib/scene3d/xianxia/dragon-materials";
import { DRAGON_PALETTE } from "@/lib/scene3d/xianxia/dragon-shape";
import type { Vec3 } from "@/lib/scene3d/xianxia/flight-path";

/** Nơi gom geometry/material để `dispose` đúng một lần. */
export type Registry = { geometries: BufferGeometry[]; materials: Material[]; instanced: InstancedMesh[] };

export type HeadParts = { group: Group; whiskers: InstancedMesh; eyeGlow: MeshBasicMaterial; jaw: Group };

const WHISKER_SEGMENTS = 16;
const WHISKER_THICKNESS = 0.1;
const WHISKER_SPECS = [
  { side: 1, reach: 1, phase: 0 },
  { side: -1, reach: 1, phase: 1.7 },
  { side: 1, reach: 0.6, phase: 3.1 },
  { side: -1, reach: 0.6, phase: 4.4 },
] as const;
const EYE_BOOST = 1.25;
const JAW_OPEN_BASE = 0.42;
const HEAD_SCALE = 1.55;
const JAW_OPEN_SWING = 0.08;
const HORN_SIDES = 10;
const HORN_RINGS = 14;

type EllipsoidSpec = { geometry: BufferGeometry; material: Material; at: Vec3; size: Vec3; name?: string };

function addEllipsoid(parent: Object3D, spec: EllipsoidSpec): Mesh {
  const mesh = new Mesh(spec.geometry, spec.material);
  mesh.position.set(...spec.at);
  mesh.scale.set(...spec.size);
  if (spec.name) mesh.name = spec.name;
  parent.add(mesh);
  return mesh;
}

type Tooth = { at: Vec3; length: number; thickness: number };

function addTeeth(parent: Object3D, teeth: readonly Tooth[], pointsDown: boolean, kit: { material: Material; registry: Registry }): void {
  const geometry = new ConeGeometry(1, 1, 6, 1);
  geometry.translate(0, 0.5, 0);
  kit.registry.geometries.push(geometry);
  const mesh = new InstancedMesh(geometry, kit.material, teeth.length);
  mesh.name = "dragon-teeth";
  kit.registry.instanced.push(mesh);
  const placement = new Object3D();
  teeth.forEach((tooth, index) => {
    placement.position.set(...tooth.at);
    placement.rotation.set(pointsDown ? Math.PI : 0, 0, 0);
    placement.scale.set(tooth.thickness, tooth.length, tooth.thickness);
    placement.updateMatrix();
    mesh.setMatrixAt(index, placement.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  parent.add(mesh);
}

function toothRow(side: number, spec: { z0: number; z1: number; count: number; y: number; halfWidth: number; length: number }): Tooth[] {
  return Array.from({ length: spec.count }, (_, index) => {
    const along = spec.count === 1 ? 0 : index / (spec.count - 1);
    const length = spec.length * (index % 3 === 1 ? 1.35 : 1) * (1 - 0.35 * along);
    return { at: [side * spec.halfWidth * (1 - 0.35 * along), spec.y, spec.z0 + (spec.z1 - spec.z0) * along] as Vec3, length, thickness: 0.065 };
  });
}

function hornCurve(side: number, shape: { out: number; rise: number; back: number }): Vec3[] {
  const { out, rise, back } = shape;
  return [
    [side * 0.5, 0.78, -0.15],
    [side * (0.5 + 0.35 * out), 0.78 + 0.45 * rise, -0.15 - 0.45 * back],
    [side * (0.5 + 0.8 * out), 0.78 + 0.95 * rise, -0.15 - 1.2 * back],
    [side * (0.5 + 1.0 * out), 0.78 + 1.2 * rise, -0.15 - 2.1 * back],
    [side * (0.5 + 0.9 * out), 0.78 + 1.15 * rise, -0.15 - 3.0 * back],
  ];
}

function hornGeometry(side: number): BufferGeometry {
  const main = taperedTubeGeometry({ points: smoothPath(hornCurve(side, { out: 1, rise: 1.15, back: 1 }), HORN_RINGS), radii: [0.2, 0.15, 0.02], sides: HORN_SIDES });
  const tine = taperedTubeGeometry({ points: smoothPath(hornCurve(side, { out: 0.9, rise: 1.3, back: 0.35 }).slice(1, 4), HORN_RINGS), radii: [0.12, 0.02], sides: HORN_SIDES });
  const lowerTine = taperedTubeGeometry({ points: smoothPath(hornCurve(side, { out: 1.5, rise: 0.5, back: 0.55 }).slice(1, 4), HORN_RINGS), radii: [0.1, 0.015], sides: HORN_SIDES });
  return mergeTubes([main, tine, lowerTine]);
}

function addHorns(parent: Object3D, kit: { material: Material; registry: Registry }): void {
  for (const side of [1, -1]) {
    const geometry = hornGeometry(side);
    kit.registry.geometries.push(geometry);
    const horn = new Mesh(geometry, kit.material);
    horn.name = "dragon-horn";
    parent.add(horn);
  }
}

function addEyes(parent: Object3D, registry: Registry): MeshBasicMaterial {
  const sphere = new SphereGeometry(1, 16, 12);
  const core = new MeshBasicMaterial({ color: new Color(DRAGON_PALETTE.cyan).multiplyScalar(EYE_BOOST) });
  const halo = new MeshBasicMaterial({ color: DRAGON_PALETTE.cyan, transparent: true, opacity: 0.55, blending: AdditiveBlending, depthWrite: false });
  registry.geometries.push(sphere);
  registry.materials.push(core, halo);
  for (const side of [1, -1]) {
    addEllipsoid(parent, { geometry: sphere, material: core, at: [side * 0.82, 0.4, 0.62], size: [0.2, 0.17, 0.25], name: "dragon-eye" });
    addEllipsoid(parent, { geometry: sphere, material: halo, at: [side * 0.82, 0.4, 0.62], size: [0.4, 0.34, 0.4], name: "dragon-halo" });
  }
  return halo;
}

function addEarFans(parent: Object3D, registry: Registry): void {
  const geometry = makeFanGeometry({ ribs: 5, spread: 1.3 });
  const material = makeFinMaterial(0.9);
  registry.geometries.push(geometry);
  registry.materials.push(material);
  for (const side of [1, -1]) {
    const fan = new Mesh(geometry, material);
    fan.name = "dragon-ear-fan";
    fan.position.set(side * 0.8, 0.28, -0.55);
    fan.scale.setScalar(2.1);
    fan.rotation.set(-Math.PI / 2 + 0.5, -side * 0.7, side * 0.9, "YXZ");
    parent.add(fan);
  }
}

function addCheekSpikes(parent: Object3D, kit: { material: Material; registry: Registry }): void {
  const geometry = new ConeGeometry(0.13, 0.9, 6);
  geometry.translate(0, 0.45, 0);
  kit.registry.geometries.push(geometry);
  for (const side of [1, -1]) {
    for (const [index, drop] of [0, 0.32].entries()) {
      const spike = new Mesh(geometry, kit.material);
      spike.name = "dragon-cheek-spike";
      spike.position.set(side * (1.0 - 0.1 * index), -0.15 - drop, 0.05 - 0.2 * index);
      spike.rotation.set(-1.75 - 0.2 * index, 0, -side * (0.7 + 0.15 * index), "YXZ");
      parent.add(spike);
    }
  }
}

function addMane(parent: Object3D, kit: { material: Material; registry: Registry }): void {
  const geometry = new ConeGeometry(0.1, 1, 6);
  geometry.translate(0, 0.5, 0);
  kit.registry.geometries.push(geometry);
  const mane = new InstancedMesh(geometry, kit.material, 9);
  mane.name = "dragon-mane";
  kit.registry.instanced.push(mane);
  const placement = new Object3D();
  for (let index = 0; index < 9; index++) {
    const along = index / 8;
    placement.position.set(0, 0.72 - 0.12 * along, -0.1 - 1.9 * along);
    placement.rotation.set(-1.9 - 0.3 * along, 0, 0);
    placement.scale.set(1, 1.2 - 0.5 * along, 1);
    placement.updateMatrix();
    mane.setMatrixAt(index, placement.matrix);
  }
  mane.frustumCulled = false;
  parent.add(mane);
}

function buildSkull(parent: Group, skin: ShaderMaterial, blob: BufferGeometry): Group {
  const skull = new Group();
  skull.name = "dragon-skull";
  addEllipsoid(skull, { geometry: blob, material: skin, at: [0, 0.12, 0], size: [1.0, 0.95, 1.2] });
  addEllipsoid(skull, { geometry: blob, material: skin, at: [0, -0.05, 1.6], size: [0.66, 0.5, 1.35] });
  addEllipsoid(skull, { geometry: blob, material: skin, at: [0, 0.02, 2.75], size: [0.55, 0.42, 0.4] });
  for (const side of [1, -1]) {
    addEllipsoid(skull, { geometry: blob, material: skin, at: [side * 0.66, 0.62, 0.55], size: [0.32, 0.17, 0.6] });
    addEllipsoid(skull, { geometry: blob, material: skin, at: [side * 0.85, -0.15, 0.2], size: [0.4, 0.5, 0.7] });
  }
  parent.add(skull);
  return skull;
}

function buildJaw(parent: Group, skin: ShaderMaterial, kit: { teeth: Material; blob: BufferGeometry; registry: Registry }): Group {
  const jaw = new Group();
  jaw.name = "dragon-jaw";
  jaw.position.set(0, -0.45, 0.1);
  addEllipsoid(jaw, { geometry: kit.blob, material: skin, at: [0, -0.12, 1.3], size: [0.58, 0.28, 1.45] });
  addEllipsoid(jaw, { geometry: kit.blob, material: skin, at: [0, -0.2, 2.6], size: [0.3, 0.18, 0.28] });
  const lower = [...toothRow(1, { z0: 0.9, z1: 2.5, count: 5, y: 0.12, halfWidth: 0.46, length: 0.34 }), ...toothRow(-1, { z0: 0.9, z1: 2.5, count: 5, y: 0.12, halfWidth: 0.46, length: 0.34 })];
  addTeeth(jaw, lower, false, { material: kit.teeth, registry: kit.registry });
  parent.add(jaw);
  return jaw;
}

/** Dựng đầu rồng dài ~4,6 đơn vị: sọ, mõm, hàm dưới hé, răng, mắt, sừng nhánh, bờm, quạt tai, bốn râu. */
export function buildHead(skin: ShaderMaterial, registry: Registry): HeadParts {
  const group = new Group();
  group.name = "dragon-head";
  group.scale.setScalar(HEAD_SCALE);
  const blob = new SphereGeometry(1, 28, 20);
  const gold = makeMetalMaterial(0x7a4a08, DRAGON_PALETTE.gold);
  const ivory = makeMetalMaterial(0x8a7a5a, DRAGON_PALETTE.ivory);
  const whiskerMaterial = new MeshBasicMaterial({ color: new Color(DRAGON_PALETTE.gold).multiplyScalar(1.5) });
  const whiskerGeometry = new CylinderGeometry(1, 1, 1, 6, 1, true);
  whiskerGeometry.rotateX(Math.PI / 2);
  registry.geometries.push(blob, whiskerGeometry);
  registry.materials.push(gold, ivory, whiskerMaterial);
  buildSkull(group, skin, blob);
  const upper = [...toothRow(1, { z0: 0.9, z1: 2.6, count: 6, y: -0.46, halfWidth: 0.55, length: 0.38 }), ...toothRow(-1, { z0: 0.9, z1: 2.6, count: 6, y: -0.46, halfWidth: 0.55, length: 0.38 })];
  addTeeth(group, upper, true, { material: ivory, registry });
  const jaw = buildJaw(group, skin, { teeth: ivory, blob, registry });
  addHorns(group, { material: gold, registry });
  addMane(group, { material: gold, registry });
  addCheekSpikes(group, { material: gold, registry });
  addEarFans(group, registry);
  const eyeGlow = addEyes(group, registry);
  const whiskers = new InstancedMesh(whiskerGeometry, whiskerMaterial, WHISKER_SPECS.length * WHISKER_SEGMENTS);
  whiskers.name = "dragon-whiskers";
  registry.instanced.push(whiskers);
  whiskers.frustumCulled = false;
  whiskers.instanceMatrix.setUsage(DynamicDrawUsage);
  group.add(whiskers);
  return { group, whiskers, eyeGlow, jaw };
}

function whiskerPoint(spec: (typeof WHISKER_SPECS)[number], progress: number, tSec: number, out: Vector3): Vector3 {
  const flutter = tSec * 2.1 + spec.phase;
  const sweep = spec.reach * progress * (1 - 0.25 * progress);
  const x = spec.side * (0.42 + 2.1 * sweep) + 0.3 * progress * Math.sin(flutter - progress * 4);
  const y = -0.12 + 0.95 * spec.reach * Math.sin(Math.PI * progress * 0.9) + 0.4 * progress * Math.sin(flutter * 1.2 - progress * 5);
  const z = 2.35 + spec.reach * (1.1 * progress - 6.2 * progress * progress);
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
      const taper = 1 - 0.75 * (step / WHISKER_SEGMENTS);
      whiskerSegment.position.copy(whiskerFrom).add(whiskerTo).multiplyScalar(0.5);
      whiskerSegment.lookAt(whiskerTo);
      whiskerSegment.scale.set(WHISKER_THICKNESS * taper, WHISKER_THICKNESS * taper, whiskerFrom.distanceTo(whiskerTo) * 1.08);
      whiskerSegment.updateMatrix();
      whiskers.setMatrixAt(whisker * WHISKER_SEGMENTS + step - 1, whiskerSegment.matrix);
      whiskerFrom.copy(whiskerTo);
    }
  });
  whiskers.instanceMatrix.needsUpdate = true;
}

/** Cử động đầu ở khung t: hàm dưới đóng mở, quầng mắt thở, râu uốn. */
export function animateHead(head: HeadParts, tSec: number): void {
  head.jaw.rotation.x = JAW_OPEN_BASE + JAW_OPEN_SWING * Math.sin(tSec * 1.6);
  head.eyeGlow.opacity = 0.5 + 0.15 * Math.sin(tSec * 2.2);
  updateWhiskers(head.whiskers, tSec);
}
