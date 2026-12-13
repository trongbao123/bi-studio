import { BufferGeometry, ConeGeometry, Group, Mesh, type Material, type ShaderMaterial } from "three";
import { makeFanGeometry, smoothPath, taperedTubeGeometry } from "@/lib/scene3d/xianxia/dragon-geometry";
import type { Registry } from "@/lib/scene3d/xianxia/dragon-head";
import { makeFinMaterial, makeMetalMaterial } from "@/lib/scene3d/xianxia/dragon-materials";
import {
  anchorToNode,
  bodyRadiusAt,
  DRAGON_PALETTE,
  FRONT_LEG_FRACTION,
  HIND_LEG_FRACTION,
  nodeAtFraction,
  PECTORAL_FIN_FRACTION,
  swingAround,
  type SpinePose,
} from "@/lib/scene3d/xianxia/dragon-shape";
import type { Vec3 } from "@/lib/scene3d/xianxia/flight-path";

type Limb = { group: Group; side: number; fraction: number; phase: number };

export type Limbs = { fins: Limb[]; legs: Limb[]; tailFan: Group };

const PECTORAL_SCALE = 5.6;
const PECTORAL_RIBS = 9;
const PECTORAL_SPREAD = 1.7;
const PECTORAL_YAW = 0.7;
const PECTORAL_ROLL = 1.15;
const PECTORAL_RISE = 0.15;
const PECTORAL_FLAP = 0.26;
const FLAP_RAD_PER_SEC = 1.7;
const LEG_SWING = 0.16;
const LEG_RAD_PER_SEC = 2;
const TAIL_FAN_SCALE = 3.4;
const TAIL_RIBS = 7;
const CLAW_COUNT = 3;
const LEG_SIDES = 12;
const LEG_RINGS = 18;

function legPoints(side: number): Vec3[] {
  return [
    [0.2 * side, -0.1, 0],
    [0.8 * side, -0.55, -0.35],
    [1.3 * side, -1.0, 0.1],
    [1.65 * side, -1.5, 0.45],
    [1.95 * side, -1.8, 0.8],
  ];
}

function addClaws(leg: Group, side: number, kit: { claw: BufferGeometry; material: Material }): void {
  const foot = legPoints(side)[4];
  for (let index = 0; index < CLAW_COUNT; index++) {
    const spread = (index - (CLAW_COUNT - 1) / 2) * 0.5;
    const claw = new Mesh(kit.claw, kit.material);
    claw.name = "dragon-claw";
    claw.position.set(foot[0] + side * 0.1 * Math.cos(spread), foot[1] - 0.05, foot[2] + 0.05);
    claw.rotation.set(Math.PI / 2 + 0.55, -spread * side, side * 0.15, "YXZ");
    leg.add(claw);
  }
}

function buildLegs(registry: Registry): Limb[] {
  const limb = makeMetalMaterial(0x0b2f8c, 0x58b4ff);
  const clawMaterial = makeMetalMaterial(0x7a4a08, DRAGON_PALETTE.gold);
  const claw = new ConeGeometry(0.12, 0.7, 6);
  claw.translate(0, 0.35, 0);
  registry.geometries.push(claw);
  registry.materials.push(limb, clawMaterial);
  const legs: Limb[] = [];
  for (const [placement, fraction] of [["front", FRONT_LEG_FRACTION], ["hind", HIND_LEG_FRACTION]] as const) {
    for (const [sideName, side] of [["left", 1], ["right", -1]] as const) {
      const group = new Group();
      group.name = `dragon-leg-${placement}-${sideName}`;
      const geometry = taperedTubeGeometry({ points: smoothPath(legPoints(side), LEG_RINGS), radii: [0.6, 0.42, 0.3, 0.26, 0.42], sides: LEG_SIDES });
      registry.geometries.push(geometry);
      group.add(new Mesh(geometry, limb));
      addClaws(group, side, { claw, material: clawMaterial });
      legs.push({ group, side, fraction, phase: legs.length * 1.3 });
    }
  }
  return legs;
}

function buildPectoralFins(material: ShaderMaterial, registry: Registry): Limb[] {
  const geometry = makeFanGeometry({ ribs: PECTORAL_RIBS, spread: PECTORAL_SPREAD });
  registry.geometries.push(geometry);
  return [["left", 1], ["right", -1]].map(([sideName, side]) => {
    const group = new Group();
    group.name = `dragon-pectoral-${sideName}`;
    const pivot = new Group();
    const membrane = new Mesh(geometry, material);
    membrane.name = "dragon-fin-membrane";
    membrane.scale.setScalar(PECTORAL_SCALE);
    membrane.rotation.order = "ZXY";
    membrane.rotation.set(-Math.PI / 2, 0, PECTORAL_ROLL);
    pivot.add(membrane);
    group.add(pivot);
    return { group, side: side as number, fraction: PECTORAL_FIN_FRACTION, phase: side === 1 ? 0 : 0.6 };
  });
}

function buildTailFan(material: ShaderMaterial, registry: Registry): Group {
  const geometry = makeFanGeometry({ ribs: TAIL_RIBS, spread: 1.9 });
  registry.geometries.push(geometry);
  const group = new Group();
  group.name = "dragon-tail-fan";
  for (const roll of [0, Math.PI / 2]) {
    const membrane = new Mesh(geometry, material);
    membrane.name = "dragon-fin-membrane";
    membrane.scale.setScalar(TAIL_FAN_SCALE);
    membrane.rotation.order = "ZXY";
    membrane.rotation.set(-Math.PI / 2, 0, roll);
    group.add(membrane);
  }
  return group;
}

/** Hai vây ngực quạt có gân, bốn chân có móng, chùm vây đuôi; cha của chúng là `object` của rồng. */
export function buildLimbs(registry: Registry): { limbs: Limbs; parent: Group } {
  const finMaterial = makeFinMaterial(1);
  registry.materials.push(finMaterial);
  const fins = buildPectoralFins(finMaterial, registry);
  const legs = buildLegs(registry);
  const tailFan = buildTailFan(finMaterial, registry);
  const parent = new Group();
  parent.name = "dragon-limbs";
  parent.add(tailFan, ...fins.map((fin) => fin.group), ...legs.map((leg) => leg.group));
  return { limbs: { fins, legs, tailFan }, parent };
}

/** Đặt và cử động chân tay theo xương sống ở khung t (thuần theo t). */
export function poseLimbs(limbs: Limbs, pose: SpinePose, tSec: number): void {
  for (const fin of limbs.fins) {
    const node = nodeAtFraction(fin.fraction, pose.visible);
    const radius = bodyRadiusAt(node / Math.max(1, pose.visible - 1));
    anchorToNode(fin.group, pose, node, { side: fin.side * radius * 0.8, up: radius * 0.25, forward: 0 });
    const pivot = fin.group.children[0];
    pivot.rotation.set(PECTORAL_RISE + PECTORAL_FLAP * Math.sin(tSec * FLAP_RAD_PER_SEC + fin.phase), -fin.side * PECTORAL_YAW, 0);
  }
  for (const leg of limbs.legs) {
    const node = nodeAtFraction(leg.fraction, pose.visible);
    const radius = bodyRadiusAt(node / Math.max(1, pose.visible - 1));
    anchorToNode(leg.group, pose, node, { side: leg.side * radius * 0.55, up: -radius * 0.55, forward: 0 });
    swingAround(leg.group, "x", LEG_SWING * Math.sin(tSec * LEG_RAD_PER_SEC + leg.phase));
  }
  const last = pose.visible - 1;
  anchorToNode(limbs.tailFan, pose, last, { side: 0, up: 0, forward: 0 });
  swingAround(limbs.tailFan, "z", 0.18 * Math.sin(tSec * 2.4));
}
