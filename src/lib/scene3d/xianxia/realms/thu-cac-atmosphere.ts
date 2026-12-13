import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  MathUtils,
  PlaneGeometry,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector2,
  Vector3,
  type IUniform,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createRandom } from "@/lib/scene3d/random";
import type { Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import { disposeTrees } from "@/lib/scene3d/xianxia/realms/dispose-trees";
import { createDriftTable, type DriftMotion, type DriftTable } from "@/lib/scene3d/xianxia/realms/drift-table";
import { markParticles, visibleCount, type Atmosphere, type Box } from "@/lib/scene3d/xianxia/realms/particles";
import { getRuneAtlas, RUNE_ATLAS } from "@/lib/scene3d/xianxia/realms/rune-atlas";
import { THU_CAC_PAVILION_AT } from "@/lib/scene3d/xianxia/realms/thu-cac-layout";
import { GLYPH_FRAGMENT, GLYPH_VERTEX } from "@/lib/scene3d/xianxia/shaders/glyph.glsl";

export const SCROLL_COUNT = 60;
export const GLYPH_COUNT = 900;

/** Hộp cuộn giấy trôi giữa các đảo; mọi vị trí (kể cả trôi quanh điểm neo) nằm trong hộp. */
export const SCROLL_BOX: Box = { min: [-70, 2, -170], max: [110, 52, -40] };

const GLYPH_RADIUS = 46;
/** Hộp ánh chữ: hình vuông quanh trục điện thư các, từ mặt đảo lên cao quá mái. */
export const GLYPH_BOX: Box = {
  min: [THU_CAC_PAVILION_AT[0] - GLYPH_RADIUS, THU_CAC_PAVILION_AT[1], THU_CAC_PAVILION_AT[2] - GLYPH_RADIUS],
  max: [THU_CAC_PAVILION_AT[0] + GLYPH_RADIUS, THU_CAC_PAVILION_AT[1] + 58, THU_CAC_PAVILION_AT[2] + GLYPH_RADIUS],
};
/** Ánh chữ nổi chậm (đơn vị/s); không lắc ngang vì chuyển động ngang là xoay quanh trục. */
export const GLYPH_MOTION: DriftMotion = { speed: { min: 0.6, max: 1.4 }, sway: 0 };

const GLYPH_SPIN = 0.18;
const GLYPH_SPIN_BASE = 0.6;
const GLYPH_SPIN_SPREAD = 0.8;
const GLYPH_COLOR = [0.9, 0.64, 0.2] as const;
const GLYPH_SIZE = [0.5, 0.95] as const;
const SCROLL_DRIFT: Vec3 = [5, 1.2, 3.5];
const SCROLL_RATE = { min: 0.12, max: 0.3 } as const;
const SCROLL_SIZE = { min: 1.6, max: 2.4 } as const;
const SCROLL_SPIN_RATIO = 0.5;
const TWO_PI = Math.PI * 2;
const MATRIX_FLOATS = 16;
const SCROLL_COLORS = { paper: [0.6, 0.46, 0.28], edge: [1.1, 0.64, 0.2] } as const;
const SCROLL_ROLL = { radius: 0.2, length: 1.6, segments: 10 } as const;
const SCROLL_STRIP = { width: 1.5, height: 1.3 } as const;
const RENDER_ORDER = { scrolls: 4, glyphs: 5 } as const;
const SEED_OFFSET = { scrolls: 5101, glyphs: GLYPH_COUNT } as const;

/** Bảng dữ liệu theo từng cuộn giấy, tính MỘT lần lúc dựng: điểm neo (x, y, z mỗi cuộn), pha 0..1 và tốc độ (rad/s). */
export type ScrollTable = { readonly anchors: Float32Array; readonly phases: Float32Array; readonly rates: Float32Array };

/** Tạo bảng cuộn giấy: điểm neo trong `SCROLL_BOX` thu vào biên trôi, tất định theo `seed`. */
export function createScrollTable(seed: number): ScrollTable {
  const rand = createRandom(seed + SEED_OFFSET.scrolls);
  const table: ScrollTable = { anchors: new Float32Array(SCROLL_COUNT * 3), phases: new Float32Array(SCROLL_COUNT), rates: new Float32Array(SCROLL_COUNT) };
  for (let index = 0; index < SCROLL_COUNT; index += 1) {
    for (let axis = 0; axis < 3; axis += 1) table.anchors[index * 3 + axis] = MathUtils.lerp(SCROLL_BOX.min[axis] + SCROLL_DRIFT[axis], SCROLL_BOX.max[axis] - SCROLL_DRIFT[axis], rand());
    table.phases[index] = rand();
    table.rates[index] = MathUtils.lerp(SCROLL_RATE.min, SCROLL_RATE.max, rand());
  }
  return table;
}

/** Tư thế một cuộn giấy: vị trí, góc xoay quanh trục đứng (rad) và độ mở 0 (cuộn chặt)..1 (mở hết). */
export type ScrollPose = { position: Vec3; spin: number; unroll: number };

export function createScrollPose(): ScrollPose {
  return { position: [0, 0, 0], spin: 0, unroll: 0 };
}

/** Tư thế cuộn `index` tại `tSec`: trôi quanh điểm neo theo sin, xoay chậm, mở/cuộn theo nhịp riêng; ghi vào `out`, không cấp phát. */
export function scrollPose(table: ScrollTable, index: number, tSec: number, out: ScrollPose): ScrollPose {
  const phase = table.phases[index];
  const angle = table.rates[index] * tSec + phase * TWO_PI;
  out.position[0] = table.anchors[index * 3] + SCROLL_DRIFT[0] * Math.sin(angle);
  out.position[1] = table.anchors[index * 3 + 1] + SCROLL_DRIFT[1] * Math.sin(angle * 1.7 + phase * TWO_PI);
  out.position[2] = table.anchors[index * 3 + 2] + SCROLL_DRIFT[2] * Math.cos(angle * 0.8);
  out.spin = angle * SCROLL_SPIN_RATIO + phase * TWO_PI;
  out.unroll = 0.5 + 0.5 * Math.sin(angle * 2.3 + phase * 7);
  return out;
}

/**
 * Vị trí ánh chữ `index` tại `tSec`: hàm CPU song sinh của `GLYPH_VERTEX` (cùng hằng số), chỉ dùng trong test.
 * Nổi lên theo `mod` trong hộp và xoay quanh trục giữa hộp với bán kính cắt ở nửa cạnh hộp.
 */
export function glyphPosition(table: DriftTable, index: number, tSec: number, out: Vec3): Vec3 {
  const height = GLYPH_BOX.max[1] - GLYPH_BOX.min[1];
  const axisX = (GLYPH_BOX.min[0] + GLYPH_BOX.max[0]) / 2;
  const axisZ = (GLYPH_BOX.min[2] + GLYPH_BOX.max[2]) / 2;
  const rise = MathUtils.euclideanModulo(table.starts[index * 3 + 1] - GLYPH_BOX.min[1] + table.speeds[index] * tSec, height);
  const offsetX = table.starts[index * 3] - axisX;
  const offsetZ = table.starts[index * 3 + 2] - axisZ;
  const radius = Math.min(Math.hypot(offsetX, offsetZ), GLYPH_RADIUS);
  const turn = Math.atan2(offsetZ, offsetX) + tSec * GLYPH_SPIN * (GLYPH_SPIN_BASE + GLYPH_SPIN_SPREAD * table.phases[index]);
  out[0] = axisX + radius * Math.cos(turn);
  out[1] = GLYPH_BOX.min[1] + rise;
  out[2] = axisZ + radius * Math.sin(turn);
  return out;
}

function fogUniforms(): Record<string, IUniform> {
  return UniformsUtils.merge([UniformsLib.fog]);
}

const SCROLL_VERTEX = /* glsl */ `
attribute float aStrip;
attribute float aUnroll;
varying float vStrip;
varying float vAcross;
varying vec3 vNormalWorld;
#include <fog_pars_vertex>
void main() {
  vec3 shaped = position;
  shaped.y *= mix(1.0, aUnroll, aStrip);
  vStrip = aStrip;
  vAcross = abs(position.x) / ${(SCROLL_STRIP.width / 2).toFixed(2)};
  vNormalWorld = normalize(mat3(modelMatrix * instanceMatrix) * normal);
  vec4 mvPosition = viewMatrix * modelMatrix * instanceMatrix * vec4(shaped, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const SCROLL_FRAGMENT = /* glsl */ `
uniform vec3 uPaper;
uniform vec3 uEdge;
varying float vStrip;
varying float vAcross;
varying vec3 vNormalWorld;
#include <fog_pars_fragment>
void main() {
  float lit = 0.62 + 0.38 * abs(normalize(vNormalWorld).y);
  float edge = smoothstep(0.78, 1.0, vAcross) * vStrip;
  vec3 color = mix(uPaper * lit, uEdge, edge);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

function scrollGeometry(): BufferGeometry {
  const roll = new CylinderGeometry(SCROLL_ROLL.radius, SCROLL_ROLL.radius, SCROLL_ROLL.length, SCROLL_ROLL.segments).rotateZ(Math.PI / 2);
  const strip = new PlaneGeometry(SCROLL_STRIP.width, SCROLL_STRIP.height).translate(0, -SCROLL_STRIP.height / 2, 0);
  for (const [part, isStrip] of [[roll, 0], [strip, 1]] as const) part.setAttribute("aStrip", new BufferAttribute(new Float32Array(part.getAttribute("position").count).fill(isStrip), 1));
  const merged = mergeGeometries([roll, strip]);
  roll.dispose();
  strip.dispose();
  if (!merged) throw new Error("Không gộp được cuộn giấy");
  return merged;
}

type ScrollRig = { mesh: InstancedMesh; table: ScrollTable; pose: ScrollPose; unroll: InstancedBufferAttribute; size: Float32Array };

function createScrolls(seed: number, time: IUniform<number>): ScrollRig {
  const geometry = scrollGeometry();
  const unroll = new InstancedBufferAttribute(new Float32Array(SCROLL_COUNT), 1).setUsage(DynamicDrawUsage);
  geometry.setAttribute("aUnroll", unroll);
  const material = new ShaderMaterial({
    vertexShader: SCROLL_VERTEX,
    fragmentShader: SCROLL_FRAGMENT,
    uniforms: { ...fogUniforms(), uTime: time, uPaper: { value: new Color(...SCROLL_COLORS.paper) }, uEdge: { value: new Color(...SCROLL_COLORS.edge) } },
    side: DoubleSide,
    fog: true,
  });
  const mesh = markParticles(new InstancedMesh(geometry, material, SCROLL_COUNT), SCROLL_COUNT);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.name = "scrolls";
  mesh.frustumCulled = false;
  mesh.renderOrder = RENDER_ORDER.scrolls;
  const rand = createRandom(seed + SEED_OFFSET.scrolls + 1);
  const size = Float32Array.from({ length: SCROLL_COUNT }, () => MathUtils.lerp(SCROLL_SIZE.min, SCROLL_SIZE.max, rand()));
  return { mesh, table: createScrollTable(seed), pose: createScrollPose(), unroll, size };
}

function updateScrolls(rig: ScrollRig): (tSec: number) => void {
  const matrices = rig.mesh.instanceMatrix.array as Float32Array;
  return (tSec) => {
    for (let index = 0; index < rig.mesh.count; index += 1) {
      scrollPose(rig.table, index, tSec, rig.pose);
      const cos = Math.cos(rig.pose.spin) * rig.size[index];
      const sin = Math.sin(rig.pose.spin) * rig.size[index];
      const at = index * MATRIX_FLOATS;
      matrices[at] = cos;
      matrices[at + 1] = 0;
      matrices[at + 2] = -sin;
      matrices[at + 3] = 0;
      matrices[at + 4] = 0;
      matrices[at + 5] = rig.size[index];
      matrices[at + 6] = 0;
      matrices[at + 7] = 0;
      matrices[at + 8] = sin;
      matrices[at + 9] = 0;
      matrices[at + 10] = cos;
      matrices[at + 11] = 0;
      matrices[at + 12] = rig.pose.position[0];
      matrices[at + 13] = rig.pose.position[1];
      matrices[at + 14] = rig.pose.position[2];
      matrices[at + 15] = 1;
      rig.unroll.array[index] = rig.pose.unroll;
    }
    rig.mesh.instanceMatrix.needsUpdate = true;
    rig.unroll.needsUpdate = true;
  };
}

function createGlyphs(seed: number, time: IUniform<number>): InstancedMesh {
  const table = createDriftTable(seed + SEED_OFFSET.glyphs, GLYPH_COUNT, GLYPH_BOX, GLYPH_MOTION);
  const geometry = new PlaneGeometry(2, 2);
  geometry.setAttribute("aStart", new InstancedBufferAttribute(table.starts, 3));
  geometry.setAttribute("aSpeed", new InstancedBufferAttribute(table.speeds, 1));
  geometry.setAttribute("aPhase", new InstancedBufferAttribute(table.phases, 1));
  const material = new ShaderMaterial({
    vertexShader: GLYPH_VERTEX,
    fragmentShader: GLYPH_FRAGMENT,
    uniforms: {
      ...fogUniforms(),
      uTime: time,
      uBoxMin: { value: new Vector3(...GLYPH_BOX.min) },
      uBoxHeight: { value: GLYPH_BOX.max[1] - GLYPH_BOX.min[1] },
      uAxis: { value: new Vector2((GLYPH_BOX.min[0] + GLYPH_BOX.max[0]) / 2, (GLYPH_BOX.min[2] + GLYPH_BOX.max[2]) / 2) },
      uRadiusMax: { value: GLYPH_RADIUS },
      uSpin: { value: GLYPH_SPIN },
      uSize: { value: new Vector2(...GLYPH_SIZE) },
      uCells: { value: RUNE_ATLAS.cells },
      uColor: { value: new Color(...GLYPH_COLOR) },
      uAtlas: { value: getRuneAtlas() },
    },
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    fog: true,
  });
  const mesh = markParticles(new InstancedMesh(geometry, material, GLYPH_COUNT), GLYPH_COUNT);
  mesh.name = "glyphs";
  mesh.frustumCulled = false;
  mesh.renderOrder = RENDER_ORDER.glyphs;
  return mesh;
}

/**
 * Khí quyển Thư các: 60 cuộn giấy trôi và mở/cuộn (đặt ma trận trên CPU bằng bảng dựng một lần, không cấp phát mỗi khung) và 900 ánh chữ vàng
 * xoắn ốc đi lên quanh điện (vị trí tính trong vertex shader, chữ lấy từ atlas phù văn dùng chung).
 *
 * @param opts.seed Hạt giống cho điểm neo cuộn giấy và điểm xuất phát ánh chữ.
 * @param opts.time Uniform thời gian dùng chung của cõi; `update` đặt lại bằng `tSec`.
 */
export function createThuCacAtmosphere(opts: { seed: number; time: IUniform<number> }): Atmosphere {
  const group = new Group();
  group.name = "thu-cac-atmosphere";
  const scrolls = createScrolls(opts.seed, opts.time);
  const glyphs = createGlyphs(opts.seed, opts.time);
  group.add(scrolls.mesh, glyphs);
  const placeScrolls = updateScrolls(scrolls);
  const update = (tSec: number): void => {
    opts.time.value = tSec;
    placeScrolls(tSec);
  };
  update(0);
  return {
    group,
    update,
    setQuality(quality) {
      for (const layer of [scrolls.mesh, glyphs]) layer.count = visibleCount(layer.userData.particleBase as number, quality.particleDensity);
    },
    dispose() {
      disposeTrees([group]);
    },
  };
}
