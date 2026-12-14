import { AdditiveBlending, Color, DoubleSide, NormalBlending, InstancedBufferAttribute, InstancedMesh, MathUtils, Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3, Group, type Blending, type IUniform } from "three";
import type { Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import type { RenderQuality } from "@/lib/scene3d/xianxia/quality";
import { disposeTrees } from "@/lib/scene3d/xianxia/realms/dispose-trees";
import { createDriftTable, type DriftMotion, type DriftTable } from "@/lib/scene3d/xianxia/realms/drift-table";
import { markLayer, markParticles, visibleCount, type Atmosphere, type Box } from "@/lib/scene3d/xianxia/realms/particles";
import { EMBER_FRAGMENT, EMBER_SHADER, EMBER_VERTEX, LAVA_FRAGMENT, LAVA_VERTEX, SMOKE_FRAGMENT, SMOKE_VERTEX } from "@/lib/scene3d/xianxia/shaders/lava.glsl";

/** Cài đặt mặt dung nham: tỉ lệ ô voronoi (ô/đơn vị), tốc độ trôi (vòng/s), bề rộng khe nứt (đơn vị ô) và độ sáng khe nứt (HDR, > 1 chạm bloom). */
export const LAVA_SETTINGS = { cellScale: 0.045, flowSpeed: 0.02, crackWidth: 0.055, glow: 1.8 };

export const EMBER_COUNT = 1200;
export const SMOKE_PUFFS = 40;
/** Hộp than hồng và hộp khói (toạ độ thế giới): từ mặt dung nham lên cao, phủ vùng trước camera trạm. */
export const EMBER_BOX: Box = { min: [-70, 0.5, -140], max: [70, 55, 30] };
export const SMOKE_BOX: Box = { min: [-150, 2, -190], max: [150, 60, 20] };
/** Than hồng nổi nhanh và lắc ngang theo `EMBER_SHADER.sway`; khói nổi chậm hơn nhiều với cùng biên độ lắc. */
export const EMBER_MOTION: DriftMotion = { speed: { min: 3, max: 8 }, sway: EMBER_SHADER.sway };
export const SMOKE_MOTION: DriftMotion = { speed: { min: 1.2, max: 2.6 }, sway: EMBER_SHADER.sway };

const AXES = 3;
const EMBER_SIZE = [0.28, 0.75] as const;
const SMOKE_SIZE = [16, 34] as const;
const SMOKE_STRENGTH = 0.55;
const SMOKE_DENSITY_FLOOR = 0.5;
const SMOKE_SEED_OFFSET = 977;
const RENDER_ORDER = { smoke: 2, embers: 3 } as const;
const CRUST = { dark: [0.012, 0.006, 0.004], warm: [0.075, 0.032, 0.016] } as const;
const CRACK = { deep: [1.0, 0.2, 0.025], hot: [1.0, 0.78, 0.28] } as const;
const FOG = { color: [0.1, 0.022, 0.01], near: 180, far: 520 } as const;
const HORIZONTAL = -Math.PI / 2;

/** Tư thế một hạt than hồng: vị trí thế giới và tuổi 0..1 (0 = vừa bay lên, 1 = sắp quay lại đáy hộp). */
export type EmberPose = { position: Vec3; life: number };

/** Tư thế rỗng dùng làm bộ đệm `out` của `emberPose`. */
export function createEmberPose(): EmberPose {
  return { position: [0, 0, 0], life: 0 };
}

/**
 * Tư thế hạt `index` tại `tSec`: hàm CPU song sinh của `EMBER_VERTEX` (cùng hằng số), chỉ dùng trong test.
 * Nổi lên theo `mod` trong hộp, lắc ngang quanh điểm xuất phát.
 */
export function emberPose(table: DriftTable, index: number, tSec: number, out: EmberPose): EmberPose {
  const height = EMBER_BOX.max[1] - EMBER_BOX.min[1];
  const rise = MathUtils.euclideanModulo(table.starts[index * AXES + 1] - EMBER_BOX.min[1] + table.speeds[index] * tSec, height);
  const swayPhase = table.phases[index] * Math.PI * 2 + tSec * EMBER_SHADER.swayRate;
  out.position[0] = table.starts[index * AXES] + EMBER_SHADER.sway * Math.sin(swayPhase);
  out.position[1] = EMBER_BOX.min[1] + rise;
  out.position[2] = table.starts[index * AXES + 2] + EMBER_SHADER.sway * Math.cos(swayPhase);
  out.life = rise / height;

  return out;
}

/** Tham số dựng biển dung nham: cạnh mặt phẳng (đơn vị thế giới) và uniform thời gian dùng chung của cõi. */
export type LavaSeaOptions = { size: number; time: IUniform<number> };

/**
 * Biển dung nham: một mặt phẳng ngang cạnh `size` tại y = 0, tô bằng voronoi trôi (vỏ nguội đen–nâu, khe nứt cam–vàng tự phát sáng).
 *
 * @param opts.size Cạnh mặt phẳng.
 * @param opts.time Uniform thời gian dùng chung của cõi; `update` của cõi đặt lại bằng `tSec`.
 */
export function createLavaSea(opts: LavaSeaOptions): Mesh {
  const uniforms = {
    uTime: opts.time,
    uCellScale: { value: LAVA_SETTINGS.cellScale },
    uFlowSpeed: { value: LAVA_SETTINGS.flowSpeed },
    uCrackWidth: { value: LAVA_SETTINGS.crackWidth },
    uGlow: { value: LAVA_SETTINGS.glow },
    uCrust: { value: new Color(...CRUST.dark) },
    uCrustWarm: { value: new Color(...CRUST.warm) },
    uCrackDeep: { value: new Color(...CRACK.deep) },
    uCrackHot: { value: new Color(...CRACK.hot) },
    uFog: { value: new Color(...FOG.color) },
    uFogRange: { value: new Vector2(FOG.near, FOG.far) },
  };
  const material = new ShaderMaterial({ vertexShader: LAVA_VERTEX, fragmentShader: LAVA_FRAGMENT, uniforms, side: DoubleSide });
  const sea = new Mesh(new PlaneGeometry(opts.size, opts.size).rotateX(HORIZONTAL), material);
  sea.name = "lava";
  sea.frustumCulled = false;

  return sea;
}

type RisingSpec = { name: string; count: number; box: Box; motion: DriftMotion; size: readonly [number, number]; vertex: string; fragment: string; seed: number; blending: Blending; order: number };

function risingLayer(spec: RisingSpec, time: IUniform<number>, extraUniforms: Record<string, IUniform>): InstancedMesh {
  const table = createDriftTable(spec.seed, spec.count, spec.box, spec.motion);
  const geometry = new PlaneGeometry(2, 2);
  geometry.setAttribute("aStart", new InstancedBufferAttribute(table.starts, AXES));
  geometry.setAttribute("aSpeed", new InstancedBufferAttribute(table.speeds, 1));
  geometry.setAttribute("aPhase", new InstancedBufferAttribute(table.phases, 1));
  const uniforms = { uTime: time, uBoxMin: { value: new Vector3(...spec.box.min) }, uBoxHeight: { value: spec.box.max[1] - spec.box.min[1] }, uSize: { value: new Vector2(...spec.size) }, ...extraUniforms };
  const material = new ShaderMaterial({ vertexShader: spec.vertex, fragmentShader: spec.fragment, uniforms, transparent: true, depthWrite: false, blending: spec.blending });
  const mesh = markParticles(new InstancedMesh(geometry, material, spec.count), spec.count);
  mesh.name = spec.name;
  mesh.frustumCulled = false;
  mesh.renderOrder = spec.order;

  return mesh;
}

/** Tham số dựng than hồng và khói: hạt giống và uniform thời gian dùng chung của cõi. */
export type EmbersOptions = { seed: number; time: IUniform<number> };

/**
 * Than hồng bay lên từ mặt dung nham (cộng màu, chạm bloom) cùng khói xám nâu ửng đỏ ở đáy; vị trí tính trong vertex shader từ thuộc tính instance và `uTime`.
 *
 * @param opts.seed Hạt giống cho điểm xuất phát; cùng seed cho cùng đám hạt.
 * @param opts.time Uniform thời gian dùng chung của cõi; `update` đặt lại bằng `tSec`.
 * @remarks `setQuality` thu số than hồng, số đám khói theo `particleDensity` và làm khói mỏng đi; `update` không cấp phát.
 */
export function createEmbers(opts: EmbersOptions): Atmosphere {
  const group = new Group();
  group.name = "embers-group";
  const coals = risingLayer({ name: "embers", count: EMBER_COUNT, box: EMBER_BOX, motion: EMBER_MOTION, size: EMBER_SIZE, vertex: EMBER_VERTEX, fragment: EMBER_FRAGMENT, seed: opts.seed, blending: AdditiveBlending, order: RENDER_ORDER.embers }, opts.time, {});
  const smoke = risingLayer({ name: "smoke", count: SMOKE_PUFFS, box: SMOKE_BOX, motion: SMOKE_MOTION, size: SMOKE_SIZE, vertex: SMOKE_VERTEX, fragment: SMOKE_FRAGMENT, seed: opts.seed + SMOKE_SEED_OFFSET, blending: NormalBlending, order: RENDER_ORDER.smoke }, opts.time, { uStrength: { value: SMOKE_STRENGTH } });
  markLayer(smoke);
  group.add(smoke, coals);
  const smokeUniforms = (smoke.material as ShaderMaterial).uniforms;
  const update = (tSec: number): void => {
    opts.time.value = tSec;
  };
  const setQuality = (quality: RenderQuality): void => {
    coals.count = visibleCount(EMBER_COUNT, quality.particleDensity);
    smoke.count = visibleCount(SMOKE_PUFFS, quality.particleDensity);
    smokeUniforms.uStrength.value = SMOKE_STRENGTH * (SMOKE_DENSITY_FLOOR + (1 - SMOKE_DENSITY_FLOOR) * quality.particleDensity);
  };
  const dispose = (): void => disposeTrees([group]);

  return { group, update, setQuality, dispose };
}
