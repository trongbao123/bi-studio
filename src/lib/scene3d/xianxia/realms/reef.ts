import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  type MeshStandardMaterialParameters,
  Quaternion,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector3,
  type IUniform,
} from "three";
import { createRandom } from "@/lib/scene3d/random";
import type { Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import { LIGHT_FALLOFF, seabedHeight, SURFACE_Y } from "@/lib/scene3d/xianxia/realms/day-bien-layout";
import { markParticles } from "@/lib/scene3d/xianxia/realms/particles";
import type { Rgb } from "@/lib/scene3d/xianxia/realms/realm-look";
import { CAUSTICS_CHUNK, glslFloat, SEAWEED_FRAGMENT, SEAWEED_VERTEX } from "@/lib/scene3d/xianxia/shaders/underwater.glsl";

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
  { x: -22, z: -6, kind: "branch", scale: 8.2, hue: ORANGE },
  { x: -8, z: -14, kind: "fan", scale: 7.1, hue: PINK },
  { x: 6, z: -4, kind: "brain", scale: 5.4, hue: ORANGE },
  { x: 16, z: -12, kind: "branch", scale: 9.8, hue: PURPLE },
  { x: -30, z: -26, kind: "anemone", scale: 5.8, hue: PINK },
  { x: -14, z: -30, kind: "branch", scale: 9.0, hue: CORAL_RED },
  { x: 2, z: -26, kind: "fan", scale: 8.6, hue: PURPLE },
  { x: 14, z: -32, kind: "brain", scale: 6.6, hue: PINK },
  { x: 26, z: -22, kind: "anemone", scale: 6.6, hue: ORANGE },
  { x: -36, z: -44, kind: "fan", scale: 9.3, hue: ORANGE },
  { x: -20, z: -48, kind: "brain", scale: 7.4, hue: CORAL_RED },
  { x: -4, z: -44, kind: "branch", scale: 10.5, hue: PINK },
  { x: 10, z: -50, kind: "anemone", scale: 7.1, hue: PURPLE },
  { x: 24, z: -46, kind: "branch", scale: 9.8, hue: ORANGE },
  { x: -28, z: -64, kind: "branch", scale: 11.2, hue: PURPLE },
  { x: -10, z: -66, kind: "fan", scale: 10.2, hue: CORAL_RED },
  { x: 6, z: -70, kind: "brain", scale: 8.6, hue: ORANGE },
  { x: 20, z: -68, kind: "fan", scale: 9.8, hue: PINK },
  { x: -42, z: -80, kind: "anemone", scale: 8.6, hue: TEAL },
  { x: -18, z: -84, kind: "branch", scale: 12.1, hue: PINK },
  { x: 0, z: -88, kind: "branch", scale: 11.7, hue: ORANGE },
  { x: 16, z: -90, kind: "brain", scale: 9.3, hue: PURPLE },
  { x: 28, z: -78, kind: "branch", scale: 10.9, hue: CORAL_RED },
];

const SCATTER = { count: 44, seed: 2026, spanX: [-44, 18], spanZ: [-6, -96], scale: [3.6, 9.6] } as const;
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

/** Mép phải của rạn: chân khóm lùi sao cho ngọn xa nhất còn cách vách vực bên phải. */
const REEF_MAX_X = 21;
const REEF_REACH_PER_SCALE = 0.75;

function clearOfCliff(site: CoralSite): number {
  return Math.min(site.x, REEF_MAX_X - site.scale * REEF_REACH_PER_SCALE);
}

export const REEF_CORALS: readonly CoralSpec[] = [...CORAL_SITES, ...scatterSites()].map((site) => {
  const x = clearOfCliff(site);
  return { at: [x, seabedHeight(x, site.z) - CORAL_SINK, site.z], kind: site.kind, scale: site.scale, hue: site.hue };
});

const BRANCH = { depth: 3, children: 3, trunkLength: 0.28, shrinkLength: 0.74, shrinkRadius: 0.7, trunkRadius: 0.095, tiltMin: 0.45, tiltMax: 0.9 } as const;
const FAN = { ribs: 13, spread: 2.2, length: 0.7, radius: 0.05, bow: 0.22, webRows: 6 } as const;
const BRAIN = { rings: [{ lift: 0.35, count: 9 }, { lift: 0.8, count: 6 }, { lift: 1.25, count: 2 }], radius: 0.5, nubRadius: 0.2 } as const;
const ANEMONE = { tentacles: 26, length: 0.38, radius: 0.04, tiltMin: 0.3, tiltMax: 1.0, droop: 0.35 } as const;
const SEED_SPREAD = { x: 31, z: 17 } as const;
const CORAL_SIDES = 6;
const TIP_TAPER = 0.4;
const COLOR_JITTER = 0.12;
const ROOT_DARKEN = 0.26;
const TIP_BRIGHTEN = 1.55;
const TIP_WARM = [1.0, 0.82, 0.55] as const;
const TIP_WARM_SHARE = 0.12;
const TIP_RAMP = { from: 0.12, to: 0.95 } as const;
const CORAL_GLOW = 0.28;
/** Điểm sáng li ti trên ngọn san hô: mật độ ô, ngưỡng hiện (càng gần 1 càng thưa) và cường độ. */
const SPARK = { density: 2.2, threshold: 0.93, strength: 1.4 } as const;
const WEB_DIM = 0.55;
const WEB_RIM = 1.3;
const REACH_PER_SCALE: Record<CoralKind, number> = { branch: 0.62, fan: 0.72, brain: 0.5, anemone: 0.55 };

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
  const normal = new Vector3(-Math.sin(facing), 0, Math.cos(facing));
  const reach = spec.scale * FAN.length;
  const radius = spec.scale * FAN.radius;
  return Array.from({ length: FAN.ribs }, (_, rib) => {
    const angle = (rib / (FAN.ribs - 1) - 0.5) * FAN.spread;
    const length = reach * (0.82 + 0.18 * Math.cos(angle * 1.6) + (rand() - 0.5) * 0.12);
    const tip = base.clone().addScaledVector(across, Math.sin(angle) * length).addScaledVector(UP, Math.cos(angle) * length).addScaledVector(normal, Math.cos(angle * 2) * FAN.bow * reach);
    return segmentBetween(base, tip, radius);
  });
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

type Rgb3 = readonly [number, number, number];

/** Màu tại điểm cách gốc `reach` (0 = chân, 1 = ngọn): chân sẫm, ngọn sáng HDR ngả ấm để phát quang. */
function gradientColor(hue: Rgb, reach: number): Rgb3 {
  const ramp = Math.min(1, Math.max(0, (reach - TIP_RAMP.from) / (TIP_RAMP.to - TIP_RAMP.from)));
  const blend = ramp * ramp * (3 - 2 * ramp);
  const weight = ROOT_DARKEN + (TIP_BRIGHTEN - ROOT_DARKEN) * blend;
  const warm = TIP_WARM_SHARE * blend;
  return [(hue[0] * (1 - warm) + TIP_WARM[0] * warm) * weight, (hue[1] * (1 - warm) + TIP_WARM[1] * warm) * weight, (hue[2] * (1 - warm) + TIP_WARM[2] * warm) * weight];
}

function reachOf(spec: CoralSpec, point: Vec3): number {
  const distance = Math.hypot(point[0] - spec.at[0], point[1] - spec.at[1], point[2] - spec.at[2]);
  return distance / (spec.scale * REACH_PER_SCALE[spec.kind]);
}

function pushVertex(buffers: MeshBuffers, point: Rgb3, normal: Rgb3, color: Rgb3): number {
  buffers.positions.push(point[0], point[1], point[2]);
  buffers.normals.push(normal[0], normal[1], normal[2]);
  buffers.colors.push(color[0], color[1], color[2]);
  return buffers.positions.length / 3 - 1;
}

/** Lăng trụ thuôn dần từ `segment.from` (bán kính đầy đủ) tới `segment.to` (bán kính `TIP_TAPER`), bịt nắp ở ngọn; màu chuyển dần chân → ngọn theo `colorAt`. */
function appendPrism(buffers: MeshBuffers, segment: CoralSegment, colorAt: (point: Vec3) => Rgb3): void {
  const [fx, fy, fz] = segment.from;
  const [tx, ty, tz] = segment.to;
  let ax = tx - fx;
  let ay = ty - fy;
  let az = tz - fz;
  const length = Math.hypot(ax, ay, az);
  if (length < 1e-6) return;
  ax /= length;
  ay /= length;
  az /= length;
  const vertical = Math.abs(ay) > 0.9;
  let sx = vertical ? 0 : -az;
  let sy = vertical ? az : 0;
  let sz = vertical ? -ay : ax;
  const sideLength = Math.hypot(sx, sy, sz) || 1;
  sx /= sideLength;
  sy /= sideLength;
  sz /= sideLength;
  const ux = ay * sz - az * sy;
  const uy = az * sx - ax * sz;
  const uz = ax * sy - ay * sx;
  const first = buffers.positions.length / 3;
  const fromColor = colorAt(segment.from);
  const toColor = colorAt(segment.to);
  for (const [ring, radius, color, cx, cy, cz] of [[0, segment.radius, fromColor, fx, fy, fz], [1, segment.radius * TIP_TAPER, toColor, tx, ty, tz]] as const) {
    for (let step = 0; step < CORAL_SIDES; step += 1) {
      const angle = (step / CORAL_SIDES) * Math.PI * 2;
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      const radial: Rgb3 = [sx * cos + ux * sin, sy * cos + uy * sin, sz * cos + uz * sin];
      pushVertex(buffers, [cx + radial[0] * radius, cy + radial[1] * radius, cz + radial[2] * radius], radial, color);
    }
    if (ring === 1) pushVertex(buffers, [cx + ax * radius * 0.5, cy + ay * radius * 0.5, cz + az * radius * 0.5], [ax, ay, az], color);
  }
  const cap = first + 2 * CORAL_SIDES;
  for (let step = 0; step < CORAL_SIDES; step += 1) {
    const next = (step + 1) % CORAL_SIDES;
    buffers.indices.push(first + step, first + next, first + CORAL_SIDES + step, first + next, first + CORAL_SIDES + next, first + CORAL_SIDES + step, first + CORAL_SIDES + step, first + CORAL_SIDES + next, cap);
  }
}

/** Màng quạt giữa các nan liền kề: dải tam giác từ gốc tới rìa, tối hơn nan, rìa sáng HDR; hai mặt thấy được nhờ DoubleSide. */
function appendFanWeb(buffers: MeshBuffers, spec: CoralSpec, ribs: readonly CoralSegment[]): void {
  const pointAt = (rib: CoralSegment, along: number): Vec3 => [rib.from[0] + (rib.to[0] - rib.from[0]) * along, rib.from[1] + (rib.to[1] - rib.from[1]) * along, rib.from[2] + (rib.to[2] - rib.from[2]) * along];
  const colorOfRow = (point: Vec3, row: number): Rgb3 => {
    const color = gradientColor(spec.hue, reachOf(spec, point));
    const rim = row === FAN.webRows ? WEB_RIM : WEB_DIM;
    return [color[0] * rim, color[1] * rim, color[2] * rim];
  };
  for (let rib = 0; rib + 1 < ribs.length; rib += 1) {
    const rows: number[][] = [];
    for (let row = 1; row <= FAN.webRows; row += 1) {
      const along = row / FAN.webRows;
      rows.push([rib, rib + 1].map((id) => {
        const point = pointAt(ribs[id], along);
        return pushVertex(buffers, point, [0, 1, 0], colorOfRow(point, row));
      }));
    }
    const rootLeft = pushVertex(buffers, ribs[rib].from, [0, 1, 0], colorOfRow(ribs[rib].from, 0));
    let previous = [rootLeft, rootLeft];
    for (const row of rows) {
      buffers.indices.push(previous[0], previous[1], row[0], previous[1], row[1], row[0]);
      previous = row;
    }
  }
}

function coralGeometry(seed: number, specs: readonly CoralSpec[]): BufferGeometry {
  const buffers: MeshBuffers = { positions: [], normals: [], colors: [], indices: [] };
  const rand = createRandom(seed + 5);
  for (const spec of specs) {
    const segments = coralBranches(seed, spec);
    const jitter = 1 + (rand() - 0.5) * 2 * COLOR_JITTER;
    const colorAt = (point: Vec3): Rgb3 => {
      const color = gradientColor(spec.hue, reachOf(spec, point));
      return [color[0] * jitter, color[1] * jitter, color[2] * jitter];
    };
    for (const segment of segments) appendPrism(buffers, segment, colorAt);
    if (spec.kind === "fan") appendFanWeb(buffers, spec, segments);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(buffers.positions), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(buffers.normals), 3));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(buffers.colors), 3));
  geometry.setIndex(buffers.indices);
  return geometry;
}

const CAUSTIC_TINT = "vec3(0.55, 0.95, 1.0)";
const CAUSTIC_STRENGTH = 0.9;

/**
 * Vật liệu đứng nhận caustics: thêm vào phát sáng vệt sáng mặt nước chạy trên mặt hướng lên, tắt dần theo độ sâu.
 *
 * @param time Uniform thời gian dùng chung của cõi (đúng object này được gán làm `uTime`).
 */
export function withCaustics(parameters: MeshStandardMaterialParameters, time: IUniform<number>): MeshStandardMaterial {
  const material = new MeshStandardMaterial(parameters);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vCausticWorld;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n  vCausticWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform float uTime;\nvarying vec3 vCausticWorld;\n${CAUSTICS_CHUNK}`)
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
  float causticUp = smoothstep(0.1, 0.9, inverseTransformDirection(normal, viewMatrix).y);
  float causticDepth = exp(-max(${glslFloat(SURFACE_Y)} - vCausticWorld.y, 0.0) * ${glslFloat(LIGHT_FALLOFF)});
  float causticSpark = causticAt(vCausticWorld.xz, uTime);
  totalEmissiveRadiance += ${CAUSTIC_TINT} * causticSpark * causticSpark * causticUp * causticDepth * ${glslFloat(CAUSTIC_STRENGTH)};`,
      );
  };
  material.customProgramCacheKey = () => "caustics";
  return material;
}

/** Vật liệu san hô: màu đỉnh là màu khuếch tán; phát sáng theo độ sáng màu nên ngọn (HDR) toả sáng hơn gốc, cộng caustics. */
function coralMaterial(time: IUniform<number>): MeshStandardMaterial {
  const material = withCaustics({ vertexColors: true, roughness: 0.62, side: DoubleSide }, time);
  const withCausticsCompile = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    withCausticsCompile(shader, renderer);
    shader.uniforms.uGlow = { value: CORAL_GLOW };
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uGlow;")
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
  float tipLevel = smoothstep(0.55, 1.6, max(vColor.r, max(vColor.g, vColor.b)));
  totalEmissiveRadiance += vColor.rgb * uGlow * (0.35 + 1.5 * tipLevel);
  vec3 sparkCell = floor(vCausticWorld * ${glslFloat(SPARK.density)});
  float sparkSeed = fract(sin(dot(sparkCell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  float sparkOn = step(${glslFloat(SPARK.threshold)}, sparkSeed) * (0.5 + 0.5 * sin(uTime * 2.3 + sparkSeed * 90.0));
  totalEmissiveRadiance += vec3(1.0, 0.95, 0.8) * sparkOn * tipLevel * ${glslFloat(SPARK.strength)};`);
  };
  material.customProgramCacheKey = () => "coral-glow-caustics";
  return material;
}

function createCoralMeshes(seed: number, time: IUniform<number>): Mesh[] {
  const kinds: readonly CoralKind[] = ["branch", "fan", "brain", "anemone"];
  return kinds.map((kind) => {
    const mesh = new Mesh(coralGeometry(seed, REEF_CORALS.filter((spec) => spec.kind === kind)), coralMaterial(time));
    mesh.name = `coral-${kind}`;
    mesh.frustumCulled = false;
    return mesh;
  });
}

const SEAWEED = {
  clumps: 34,
  spanX: [-46, 30],
  spanZ: [18, -96],
  clumpRadius: 2.8,
  height: [1.8, 5.2],
  width: 0.55,
  tipWidth: 0.05,
  blades: 3,
  segments: 10,
  sway: 0.95,
  root: [0.02, 0.14, 0.12],
  tip: [0.22, 0.85, 0.55],
} as const;

/** Một cụm lá rong: `blades` dải thuôn nhọn về ngọn, xoay đều quanh trục đứng để nhìn từ hướng nào cũng có bề dày. */
function seaweedGeometry(): BufferGeometry {
  const { blades, segments, width, tipWidth } = SEAWEED;
  const positions = new Float32Array(blades * (segments + 1) * 2 * 3);
  const indices: number[] = [];
  for (let blade = 0; blade < blades; blade += 1) {
    const yaw = (blade / blades) * Math.PI;
    const [dirX, dirZ] = [Math.cos(yaw), Math.sin(yaw)];
    for (let step = 0; step <= segments; step += 1) {
      const along = step / segments;
      const half = 0.5 * (width + (tipWidth - width) * Math.pow(along, 0.7)) * (1 + 0.35 * Math.sin(along * Math.PI));
      const at = ((blade * (segments + 1) + step) * 2) * 3;
      positions.set([-dirX * half, along, -dirZ * half, dirX * half, along, dirZ * half], at);
      if (step < segments) {
        const left = (blade * (segments + 1) + step) * 2;
        indices.push(left, left + 1, left + 2, left + 1, left + 3, left + 2);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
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
    defines: { SURFACE_Y: glslFloat(SURFACE_Y), LIGHT_FALLOFF: glslFloat(LIGHT_FALLOFF), SWAY_AMPLITUDE: glslFloat(SEAWEED.sway) },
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
  reef.add(...createCoralMeshes(opts.seed, opts.time), createSeaweed(opts.seed, opts.time));
  return reef;
}
