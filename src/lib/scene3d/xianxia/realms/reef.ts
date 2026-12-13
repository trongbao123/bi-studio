import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector3,
  type IUniform,
} from "three";
import { createRandom } from "@/lib/scene3d/random";
import type { Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import { LIGHT_FALLOFF } from "@/lib/scene3d/xianxia/realms/day-bien-terrain";
import { seabedHeight, SURFACE_Y } from "@/lib/scene3d/xianxia/realms/day-bien-layout";
import { markParticles } from "@/lib/scene3d/xianxia/realms/particles";
import type { Rgb } from "@/lib/scene3d/xianxia/realms/realm-look";
import { SEAWEED_FRAGMENT, SEAWEED_VERTEX } from "@/lib/scene3d/xianxia/shaders/underwater.glsl";

export const SEAWEED_COUNT = 500;

export type CoralKind = "branch" | "fan" | "brain" | "anemone";

/** Một khóm san hô: gốc `at` trên đáy, loại, kích thước (`scale`) và màu chủ đạo. */
export type CoralSpec = { at: Vec3; kind: CoralKind; scale: number; hue: Rgb };

/** Một đoạn thân/nhánh: hai đầu thế giới và bán kính ở đầu `from` (thu nhỏ dần về `to`). */
export type CoralSegment = { from: Vec3; to: Vec3; radius: number };

const PINK: Rgb = [0.98, 0.22, 0.48];
const ORANGE: Rgb = [1.0, 0.42, 0.08];
const PURPLE: Rgb = [0.5, 0.16, 0.85];
const CORAL_RED: Rgb = [0.95, 0.12, 0.18];
const TEAL: Rgb = [0.2, 0.75, 0.7];

const CORAL_SINK = 0.25;

type CoralSite = { x: number; z: number; kind: CoralKind; scale: number; hue: Rgb };

/** Các khóm san hô rải thành dải trước camera, tập trung hai bên lối rồng bay; chân cắm vào đáy theo `seabedHeight`. */
const CORAL_SITES: readonly CoralSite[] = [
  { x: -22, z: -6, kind: "branch", scale: 5.5, hue: ORANGE },
  { x: -8, z: -14, kind: "fan", scale: 4.7, hue: PINK },
  { x: 6, z: -4, kind: "brain", scale: 3.6, hue: ORANGE },
  { x: 16, z: -12, kind: "branch", scale: 6.5, hue: PURPLE },
  { x: -30, z: -26, kind: "anemone", scale: 3.9, hue: PINK },
  { x: -14, z: -30, kind: "branch", scale: 6.0, hue: CORAL_RED },
  { x: 2, z: -26, kind: "fan", scale: 5.7, hue: PURPLE },
  { x: 14, z: -32, kind: "brain", scale: 4.4, hue: PINK },
  { x: 26, z: -22, kind: "anemone", scale: 4.4, hue: ORANGE },
  { x: -36, z: -44, kind: "fan", scale: 6.2, hue: ORANGE },
  { x: -20, z: -48, kind: "brain", scale: 4.9, hue: CORAL_RED },
  { x: -4, z: -44, kind: "branch", scale: 7.0, hue: PINK },
  { x: 10, z: -50, kind: "anemone", scale: 4.7, hue: PURPLE },
  { x: 24, z: -46, kind: "branch", scale: 6.5, hue: ORANGE },
  { x: -28, z: -64, kind: "branch", scale: 7.5, hue: PURPLE },
  { x: -10, z: -66, kind: "fan", scale: 6.8, hue: CORAL_RED },
  { x: 6, z: -70, kind: "brain", scale: 5.7, hue: ORANGE },
  { x: 20, z: -68, kind: "fan", scale: 6.5, hue: PINK },
  { x: -42, z: -80, kind: "anemone", scale: 5.7, hue: TEAL },
  { x: -18, z: -84, kind: "branch", scale: 8.1, hue: PINK },
  { x: 0, z: -88, kind: "branch", scale: 7.8, hue: ORANGE },
  { x: 16, z: -90, kind: "brain", scale: 6.2, hue: PURPLE },
  { x: 28, z: -78, kind: "branch", scale: 7.3, hue: CORAL_RED },
];

const SCATTER = { count: 44, seed: 2026, spanX: [-44, 34], spanZ: [-6, -96], scale: [2.4, 6.4] } as const;
const SCATTER_KINDS: readonly CoralKind[] = ["branch", "branch", "fan", "brain", "anemone"];
const SCATTER_HUES: readonly Rgb[] = [PINK, ORANGE, PURPLE, CORAL_RED, ORANGE, PINK, ORANGE, TEAL];

function scatterSites(): CoralSite[] {
  const rand = createRandom(SCATTER.seed);
  return Array.from({ length: SCATTER.count }, () => ({
    x: SCATTER.spanX[0] + (SCATTER.spanX[1] - SCATTER.spanX[0]) * rand(),
    z: SCATTER.spanZ[0] + (SCATTER.spanZ[1] - SCATTER.spanZ[0]) * rand(),
    kind: SCATTER_KINDS[Math.floor(rand() * SCATTER_KINDS.length)],
    scale: SCATTER.scale[0] + (SCATTER.scale[1] - SCATTER.scale[0]) * rand(),
    hue: SCATTER_HUES[Math.floor(rand() * SCATTER_HUES.length)],
  }));
}

export const REEF_CORALS: readonly CoralSpec[] = [...CORAL_SITES, ...scatterSites()].map((site) => ({ at: [site.x, seabedHeight(site.x, site.z) - CORAL_SINK, site.z], kind: site.kind, scale: site.scale, hue: site.hue }));

const BRANCH = { depth: 3, children: 3, trunkLength: 0.42, shrinkLength: 0.72, shrinkRadius: 0.62, trunkRadius: 0.1, tiltMin: 0.45, tiltMax: 0.85 } as const;
const FAN = { spokes: 11, arcs: 5, spread: 2.4, length: 1.05, radius: 0.06 } as const;
const BRAIN = { rings: [{ lift: 0.35, count: 8 }, { lift: 0.8, count: 5 }, { lift: 1.25, count: 1 }], radius: 0.7, nubRadius: 0.22 } as const;
const ANEMONE = { tentacles: 20, length: 0.55, radius: 0.045, tiltMin: 0.3, tiltMax: 1.0, droop: 0.35 } as const;
const SEED_SPREAD = { x: 31, z: 17 } as const;
const CORAL_SIDES = 5;
const TIP_TAPER = 0.62;
const TIP_LIGHTEN = 0.12;
const COLOR_JITTER = 0.12;
const CORAL_GLOW = 0.4;

const UP = new Vector3(0, 1, 0);

function segmentBetween(from: Vector3, to: Vector3, radius: number): CoralSegment {
  return { from: from.toArray() as Vec3, to: to.toArray() as Vec3, radius };
}

/** Một bước đệ quy của san hô nhánh: đoạn bắt đầu ở `base` theo `direction`, còn `depth` lớp con nữa phía dưới. */
type BranchStep = { base: Vector3; direction: Vector3; length: number; radius: number; depth: number };

function branchSegments(spec: CoralSpec, rand: () => number): CoralSegment[] {
  const segments: CoralSegment[] = [];
  const grow = ({ base, direction, length, radius, depth }: BranchStep): void => {
    const tip = base.clone().addScaledVector(direction, length);
    segments.push(segmentBetween(base, tip, radius));
    if (depth >= BRANCH.depth) return;
    for (let child = 0; child < BRANCH.children; child += 1) {
      const yaw = ((child + rand() * 0.6) / BRANCH.children) * Math.PI * 2;
      const tilt = BRANCH.tiltMin + (BRANCH.tiltMax - BRANCH.tiltMin) * rand();
      const sideways = new Vector3(Math.cos(yaw), 0, Math.sin(yaw));
      const bent = direction.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(sideways, Math.sin(tilt)).normalize();
      grow({ base: tip, direction: bent, length: length * BRANCH.shrinkLength, radius: radius * BRANCH.shrinkRadius, depth: depth + 1 });
    }
  };
  grow({ base: new Vector3(...spec.at), direction: UP, length: spec.scale * BRANCH.trunkLength, radius: spec.scale * BRANCH.trunkRadius, depth: 0 });
  return segments;
}

function fanSegments(spec: CoralSpec, rand: () => number): CoralSegment[] {
  const base = new Vector3(...spec.at);
  const facing = rand() * Math.PI;
  const across = new Vector3(Math.cos(facing), 0, Math.sin(facing));
  const reach = spec.scale * FAN.length;
  const rim = (spoke: number, along: number): Vector3 => {
    const angle = (spoke / (FAN.spokes - 1) - 0.5) * FAN.spread;
    return base.clone().addScaledVector(across, Math.sin(angle) * reach * along).addScaledVector(UP, Math.cos(angle) * reach * along);
  };
  const radius = spec.scale * FAN.radius;
  const segments: CoralSegment[] = [];
  for (let spoke = 0; spoke < FAN.spokes; spoke += 1) segments.push(segmentBetween(base, rim(spoke, 1), radius));
  for (let arc = 1; arc <= FAN.arcs; arc += 1) {
    const along = arc / FAN.arcs;
    for (let spoke = 0; spoke < FAN.spokes - 1; spoke += 1) segments.push(segmentBetween(rim(spoke, along), rim(spoke + 1, along), radius * 0.8));
  }
  return segments;
}

function brainSegments(spec: CoralSpec, rand: () => number): CoralSegment[] {
  const base = new Vector3(...spec.at);
  const reach = spec.scale * BRAIN.radius;
  const segments: CoralSegment[] = [];
  for (const ring of BRAIN.rings) {
    const elevation = Math.min(1, ring.lift / (BRAIN.rings[BRAIN.rings.length - 1].lift));
    for (let nub = 0; nub < ring.count; nub += 1) {
      const yaw = ((nub + rand() * 0.5) / ring.count) * Math.PI * 2;
      const outward = Math.sqrt(Math.max(0, 1 - elevation * elevation));
      const direction = new Vector3(Math.cos(yaw) * outward, elevation, Math.sin(yaw) * outward);
      segments.push(segmentBetween(base.clone().addScaledVector(direction, reach * 0.3), base.clone().addScaledVector(direction, reach), spec.scale * BRAIN.nubRadius));
    }
  }
  return segments;
}

function anemoneSegments(spec: CoralSpec, rand: () => number): CoralSegment[] {
  const base = new Vector3(...spec.at);
  const segments: CoralSegment[] = [];
  for (let tentacle = 0; tentacle < ANEMONE.tentacles; tentacle += 1) {
    const yaw = ((tentacle + rand() * 0.7) / ANEMONE.tentacles) * Math.PI * 2;
    const tilt = ANEMONE.tiltMin + (ANEMONE.tiltMax - ANEMONE.tiltMin) * rand();
    const outward = new Vector3(Math.cos(yaw), 0, Math.sin(yaw));
    const length = spec.scale * ANEMONE.length;
    const middle = base.clone().addScaledVector(UP, Math.cos(tilt) * length).addScaledVector(outward, Math.sin(tilt) * length);
    const tip = middle.clone().addScaledVector(UP, length * 0.6).addScaledVector(outward, length * ANEMONE.droop);
    const radius = spec.scale * ANEMONE.radius;
    segments.push(segmentBetween(base, middle, radius), segmentBetween(middle, tip, radius * 0.8));
  }
  return segments;
}

const SEGMENT_BUILDERS: Record<CoralKind, (spec: CoralSpec, rand: () => number) => CoralSegment[]> = {
  branch: branchSegments,
  fan: fanSegments,
  brain: brainSegments,
  anemone: anemoneSegments,
};

/**
 * Các đoạn cấu thành một khóm san hô theo loại: nhánh đệ quy, quạt xương cá, mô tròn gồ, hoặc tua hải quỳ.
 * Thuần: cùng `seed` và `spec` cho cùng kết quả; chỉ gọi lúc dựng.
 */
export function coralBranches(seed: number, spec: CoralSpec): readonly CoralSegment[] {
  const siteSeed = seed + Math.floor(spec.at[0] * SEED_SPREAD.x + spec.at[2] * SEED_SPREAD.z);
  return SEGMENT_BUILDERS[spec.kind](spec, createRandom(siteSeed));
}

type MeshBuffers = { positions: number[]; normals: number[]; colors: number[]; indices: number[] };

function appendPrism(buffers: MeshBuffers, segment: CoralSegment, color: Color): void {
  const from = new Vector3(...segment.from);
  const axis = new Vector3(...segment.to).sub(from);
  const length = axis.length();
  if (length < 1e-6) return;
  axis.divideScalar(length);
  const helper = Math.abs(axis.y) > 0.9 ? new Vector3(1, 0, 0) : UP;
  const side = new Vector3().crossVectors(axis, helper).normalize();
  const forward = new Vector3().crossVectors(axis, side);
  const first = buffers.positions.length / 3;
  const tipColor = color.clone().lerp(new Color(1, 1, 1), TIP_LIGHTEN);
  for (const [ring, radius, ringColor] of [[0, segment.radius, color], [1, segment.radius * TIP_TAPER, tipColor]] as const) {
    const center = from.clone().addScaledVector(axis, length * ring);
    for (let step = 0; step < CORAL_SIDES; step += 1) {
      const angle = (step / CORAL_SIDES) * Math.PI * 2;
      const radial = side.clone().multiplyScalar(Math.cos(angle)).addScaledVector(forward, Math.sin(angle));
      const point = center.clone().addScaledVector(radial, radius);
      buffers.positions.push(point.x, point.y, point.z);
      buffers.normals.push(radial.x, radial.y, radial.z);
      buffers.colors.push(ringColor.r, ringColor.g, ringColor.b);
    }
  }
  for (let step = 0; step < CORAL_SIDES; step += 1) {
    const next = (step + 1) % CORAL_SIDES;
    buffers.indices.push(first + step, first + next, first + CORAL_SIDES + step, first + next, first + CORAL_SIDES + next, first + CORAL_SIDES + step);
  }
}

function coralGeometry(seed: number, specs: readonly CoralSpec[]): BufferGeometry {
  const buffers: MeshBuffers = { positions: [], normals: [], colors: [], indices: [] };
  const rand = createRandom(seed + 5);
  for (const spec of specs) {
    const base = new Color(...spec.hue);
    for (const segment of coralBranches(seed, spec)) {
      const jitter = 1 + (rand() - 0.5) * 2 * COLOR_JITTER;
      appendPrism(buffers, segment, base.clone().multiplyScalar(jitter));
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(buffers.positions), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(buffers.normals), 3));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(buffers.colors), 3));
  geometry.setIndex(buffers.indices);
  return geometry;
}

/** Vật liệu san hô: màu đỉnh làm màu khuếch tán và cũng phát sáng nhẹ để giữ tông ấm dưới nước lam. */
function coralMaterial(): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uGlow = { value: CORAL_GLOW };
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uGlow;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n  totalEmissiveRadiance += vColor.rgb * uGlow;");
  };
  material.customProgramCacheKey = () => "coral-glow";
  return material;
}

function createCoralMeshes(seed: number): Mesh[] {
  const kinds: readonly CoralKind[] = ["branch", "fan", "brain", "anemone"];
  return kinds.map((kind) => {
    const material = coralMaterial();
    const mesh = new Mesh(coralGeometry(seed, REEF_CORALS.filter((spec) => spec.kind === kind)), material);
    mesh.name = `coral-${kind}`;
    mesh.frustumCulled = false;
    return mesh;
  });
}

const SEAWEED = {
  clumps: 34,
  perClump: Math.ceil(SEAWEED_COUNT / 34),
  spanX: [-46, 36],
  spanZ: [18, -96],
  clumpRadius: 2.8,
  height: [1.6, 4.8],
  width: 0.42,
  segments: 12,
  sway: 0.75,
  root: [0.02, 0.14, 0.12],
  tip: [0.16, 0.6, 0.4],
} as const;

function seaweedGeometry(): PlaneGeometry {
  const strip = new PlaneGeometry(SEAWEED.width, 1, 1, SEAWEED.segments);
  strip.translate(0, 0.5, 0);
  return strip;
}

function placeSeaweed(mesh: InstancedMesh, phases: Float32Array, seed: number): void {
  const rand = createRandom(seed + 77);
  const matrix = new Matrix4();
  const orientation = new Quaternion();
  const clumps = Array.from({ length: SEAWEED.clumps }, () => ({
    x: SEAWEED.spanX[0] + (SEAWEED.spanX[1] - SEAWEED.spanX[0]) * rand(),
    z: SEAWEED.spanZ[0] + (SEAWEED.spanZ[1] - SEAWEED.spanZ[0]) * rand(),
  }));
  for (let index = 0; index < SEAWEED_COUNT; index += 1) {
    const clump = clumps[index % SEAWEED.clumps];
    const x = clump.x + (rand() - 0.5) * 2 * SEAWEED.clumpRadius;
    const z = clump.z + (rand() - 0.5) * 2 * SEAWEED.clumpRadius;
    const height = SEAWEED.height[0] + (SEAWEED.height[1] - SEAWEED.height[0]) * rand();
    orientation.setFromAxisAngle(UP, rand() * Math.PI);
    mesh.setMatrixAt(index, matrix.compose(new Vector3(x, seabedHeight(x, z) - 0.05, z), orientation, new Vector3(1, height, 1)));
    phases[index] = rand();
  }
}

function createSeaweed(seed: number, time: IUniform<number>): InstancedMesh {
  const geometry = seaweedGeometry();
  const phases = new Float32Array(SEAWEED_COUNT);
  const material = new ShaderMaterial({
    vertexShader: SEAWEED_VERTEX,
    fragmentShader: SEAWEED_FRAGMENT,
    uniforms: { ...UniformsUtils.merge([UniformsLib.fog]), uTime: time, uRootColor: { value: new Vector3(...SEAWEED.root) }, uTipColor: { value: new Vector3(...SEAWEED.tip) } },
    defines: { SURFACE_Y: SURFACE_Y.toFixed(1), LIGHT_FALLOFF: LIGHT_FALLOFF.toFixed(4), SWAY_AMPLITUDE: SEAWEED.sway.toFixed(3) },
    side: DoubleSide,
    fog: true,
  });
  const mesh = new InstancedMesh(geometry, material, SEAWEED_COUNT);
  placeSeaweed(mesh, phases, seed);
  geometry.setAttribute("aPhase", new InstancedBufferAttribute(phases, 1));
  mesh.name = "seaweed";
  mesh.frustumCulled = false;
  return markParticles(mesh, SEAWEED_COUNT);
}

/** Tham số dựng rạn: hạt giống và uniform thời gian dùng chung của cõi. */
type ReefOptions = { seed: number; time: IUniform<number> };

/**
 * Rạn san hô: bốn lớp san hô gộp theo loại (nhánh, quạt, mô tròn, hải quỳ) và một lớp rong instanced lắc trong vertex shader.
 *
 * @param opts.time Uniform thời gian dùng chung của cõi, đặt bằng `update(t)`.
 */
export function createReef(opts: ReefOptions): Group {
  const reef = new Group();
  reef.name = "reef";
  reef.add(...createCoralMeshes(opts.seed), createSeaweed(opts.seed, opts.time));
  return reef;
}
