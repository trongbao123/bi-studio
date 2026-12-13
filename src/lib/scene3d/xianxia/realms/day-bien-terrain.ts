import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  AdditiveBlending,
  MathUtils,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
  UniformsLib,
  UniformsUtils,
  Vector3,
  type IUniform,
} from "three";
import { createRandom } from "@/lib/scene3d/random";
import {
  DAY_BIEN_FOG,
  DAY_BIEN_LIGHT_DIRECTION,
  LEFT_CLIFF_X,
  RIGHT_CLIFF_X,
  SEABED_Y,
  seabedHeight,
  SURFACE_Y,
} from "@/lib/scene3d/xianxia/realms/day-bien-layout";
import { rockTone, withMoonRim } from "@/lib/scene3d/xianxia/realms/island-dressing";
import { markLayer } from "@/lib/scene3d/xianxia/realms/particles";
import { paint } from "@/lib/scene3d/xianxia/realms/scenery";
import {
  LIGHT_SHAFT_FRAGMENT,
  LIGHT_SHAFT_VERTEX,
  SEABED_FRAGMENT,
  SEABED_VERTEX,
  SURFACE_BELOW_FRAGMENT,
  SURFACE_BELOW_VERTEX,
  WATER_GRADIENT_FRAGMENT,
  WATER_GRADIENT_VERTEX,
} from "@/lib/scene3d/xianxia/shaders/underwater.glsl";

/** Số tia sáng khi mật độ hạt = 1 và số tia tối thiểu còn lại khi mật độ rất thấp. */
export const LIGHT_SHAFT_COUNT = 10;
const MIN_LIGHT_SHAFTS = 2;
const INDICES_PER_SHAFT = 6;
const SHAFT_STRENGTH_FLOOR = 0.55;

/** Hệ số tắt sáng theo mỗi đơn vị sâu dưới mặt nước (dùng chung đáy biển và rong). */
export const LIGHT_FALLOFF = 0.028;

const SEABED = { size: 360, cells: 80, centerZ: -90, sand: new Color("#5a9487"), silt: new Color("#2f6f72"), warm: new Color("#b88a6a") } as const;
const WARM_NOISE = { scale: 0.05, offset: 40, from: 0.95, to: 1.25, share: 0.55 } as const;
const SEABED_LIGHT = { sun: [0.7, 0.9, 0.9], ambient: [0.16, 0.28, 0.34] } as const;
const SILT_NOISE_SCALE = 0.11;
const SILT_START = 0.7;
const SILT_END = 1.2;
const CLIFF = { nearZ: 30, farZ: -200, floorY: -14, relief: 9, lean: 8, massScale: { z: 0.04, y: 0.06 }, cragScale: { z: 0.22, y: 0.3 }, cragDepth: 1.3, ledgeCount: 0.1, ledgeDepth: 4.2 } as const;
const CLIFF_FLOOR_COLOR = new Color("#03121b");
const CLIFF_CREST_COLOR = new Color("#14516a");
const CLIFF_ALGAE_COLOR = new Color("#1f7b66");
const ALGAE_BAND = 14;
const ALGAE_MIN_FACING = 0.2;
const SURFACE_SIZE = 1600;
const SNELL_COS = { from: 0.3, to: 0.55 } as const;
const SURFACE_COLORS = { window: [0.12, 0.42, 0.52], mirror: [0.015, 0.13, 0.19] } as const;
const GRADIENT_COLORS = { zenith: [0.015, 0.16, 0.23], abyss: [0.004, 0.035, 0.07] } as const;
const SHAFT = { far: 150, color: [0.45, 0.95, 1.0], topHalfWidth: [3.5, 7], bottomWiden: 2.2, yawSpread: 0.5, spanX: [-55, 40], spanZ: [-120, -24], goldenStep: 0.618034 } as const;
const SHAFT_FILL_VERTICES = 4;
const RENDER_ORDER = { gradient: -10, surface: -5, shafts: 3 } as const;

/** Bộ đệm màu dùng chung khi tô đỉnh lúc dựng, tránh cấp phát một màu cho mỗi đỉnh. */
const scratchColor = new Color();

const toVec3 = (color: Color): [number, number, number] => [color.r, color.g, color.b];

function fogUniforms(time: IUniform<number>, extra: Record<string, IUniform>): Record<string, IUniform> {
  return { ...UniformsUtils.merge([UniformsLib.fog]), uTime: time, ...extra };
}

function ratioToString(value: number): string {
  return value.toFixed(4);
}

const smoothstep = (from: number, to: number, value: number): number => MathUtils.smoothstep(value, from, to);

/** Đáy cát lượn sóng: lưới phẳng nhấc theo `seabedHeight`, cát xanh ngọc xen vệt bùn tối. */
export function createSeabed(time: IUniform<number>): Mesh {
  const geometry = new PlaneGeometry(SEABED.size, SEABED.size, SEABED.cells, SEABED.cells);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, 0, SEABED.centerZ);
  const positions = geometry.getAttribute("position");
  for (let index = 0; index < positions.count; index += 1) {
    positions.setY(index, seabedHeight(positions.getX(index), positions.getZ(index)));
  }
  geometry.deleteAttribute("uv");
  geometry.computeVertexNormals();
  const colors = new Float32Array(positions.count * 3);
  for (let index = 0; index < positions.count; index += 1) {
    const silt = smoothstep(SILT_START, SILT_END, rockTone(positions.getX(index) * SILT_NOISE_SCALE, 0, positions.getZ(index) * SILT_NOISE_SCALE));
    const warm = smoothstep(WARM_NOISE.from, WARM_NOISE.to, rockTone(positions.getX(index) * WARM_NOISE.scale + WARM_NOISE.offset, 3, positions.getZ(index) * WARM_NOISE.scale));
    scratchColor.copy(SEABED.sand).lerp(SEABED.warm, warm * WARM_NOISE.share).lerp(SEABED.silt, silt);
    colors.set([scratchColor.r, scratchColor.g, scratchColor.b], index * 3);
  }
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  const material = new ShaderMaterial({
    vertexShader: SEABED_VERTEX,
    fragmentShader: SEABED_FRAGMENT,
    uniforms: fogUniforms(time, {
      uLightDir: { value: new Vector3(...DAY_BIEN_LIGHT_DIRECTION) },
      uSunColor: { value: new Vector3(...SEABED_LIGHT.sun) },
      uAmbientColor: { value: new Vector3(...SEABED_LIGHT.ambient) },
    }),
    defines: { SURFACE_Y: SURFACE_Y.toFixed(1), LIGHT_FALLOFF: ratioToString(LIGHT_FALLOFF) },
    vertexColors: true,
    fog: true,
  });
  const seabed = new Mesh(geometry, material);
  seabed.name = "seabed";
  seabed.frustumCulled = false;
  return seabed;
}

const fract = (value: number): number => value - Math.floor(value);

function latticeValue(cellX: number, cellY: number): number {
  return fract(Math.sin(cellX * 127.1 + cellY * 311.7) * 43758.5453);
}

function valueNoise2(x: number, y: number): number {
  const cellX = Math.floor(x);
  const cellY = Math.floor(y);
  const localX = smoothstep(0, 1, x - cellX);
  const localY = smoothstep(0, 1, y - cellY);
  const bottom = latticeValue(cellX, cellY) * (1 - localX) + latticeValue(cellX + 1, cellY) * localX;
  const top = latticeValue(cellX, cellY + 1) * (1 - localX) + latticeValue(cellX + 1, cellY + 1) * localX;
  return bottom * (1 - localY) + top * localY;
}

/** Nhiễu mịn hai tầng, trong [0, 1]. */
function fbm2(x: number, y: number): number {
  return 0.65 * valueNoise2(x, y) + 0.35 * valueNoise2(x * 2.3 + 5.2, y * 2.3 + 1.7);
}

/** Màu vách tại độ cao `y` (tối ở chân, sáng dần về mặt nước) nhân vân đá, rêu lục ở dải thấp nơi mặt vách hướng lên. */
function cliffColor(x: number, y: number, z: number, normalY: number): Color {
  const height = smoothstep(CLIFF.floorY, SURFACE_Y, y);
  const algae = (1 - smoothstep(SEABED_Y, SEABED_Y + ALGAE_BAND, y)) * smoothstep(ALGAE_MIN_FACING, 1, normalY + 0.35);
  return scratchColor.copy(CLIFF_FLOOR_COLOR).lerp(CLIFF_CREST_COLOR, height).multiplyScalar(rockTone(x, y, z)).lerp(CLIFF_ALGAE_COLOR, algae * 0.6);
}

/** Một vách: x của mặt vách, hướng mặt vách, hạt giống, tên mesh và số ô lưới (z × y). */
type CliffSpec = { wallX: number; facing: 1 | -1; seed: number; name: string; grid: { columns: number; rows: number } };

const NEAR_CLIFF_GRID = { columns: 110, rows: 44 } as const;
const FAR_CLIFF_GRID = { columns: 48, rows: 22 } as const;

/**
 * Một mặt vách vực dựng từ lưới (z, y): mặt đá gồ ghề theo nhiễu vân dọc, nghiêng chồm về phía trạm khi lên cao.
 * `facing` = +1 khi vách bên trái (mặt quay về +x), −1 khi bên phải.
 */
function cliffWall({ wallX, facing, seed, name, grid }: CliffSpec): Mesh {
  const { columns, rows } = grid;
  const positions = new Float32Array((columns + 1) * (rows + 1) * 3);
  for (let row = 0; row <= rows; row += 1) {
    const y = CLIFF.floorY + ((SURFACE_Y + 6 - CLIFF.floorY) * row) / rows;
    for (let column = 0; column <= columns; column += 1) {
      const z = CLIFF.nearZ + ((CLIFF.farZ - CLIFF.nearZ) * column) / columns;
      const mass = fbm2(z * CLIFF.massScale.z + seed, y * CLIFF.massScale.y) - 0.5;
      const crag = fbm2(z * CLIFF.cragScale.z, y * CLIFF.cragScale.y + seed) - 0.5;
      const tier = fract(y * CLIFF.ledgeCount + 2 * fbm2(z * 0.03, y * 0.02 + seed));
      const lean = CLIFF.lean * smoothstep(SEABED_Y, SURFACE_Y, y);
      const offset = (CLIFF.relief * 2 * mass + CLIFF.cragDepth * 2 * crag + CLIFF.ledgeDepth * tier * tier - lean) * facing;
      positions.set([wallX + offset, y, z], (row * (columns + 1) + column) * 3);
    }
  }
  const indices: number[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const corner = row * (columns + 1) + column;
      indices.push(corner, corner + 1, corner + columns + 1, corner + 1, corner + columns + 2, corner + columns + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  const painted = paint(geometry, cliffColor);
  const mesh = new Mesh(painted, withMoonRim({ vertexColors: true, roughness: 0.92, metalness: 0.02, side: DoubleSide }));
  mesh.name = name;
  mesh.frustumCulled = false;
  return mesh;
}

/** Hai vách vực: vách gần bên phải trạm (tên `reef-cliff`, là vật cản của đường bay web) và vách xa bên trái. */
export function createCliffs(seed: number): Mesh[] {
  return [
    cliffWall({ wallX: RIGHT_CLIFF_X, facing: -1, seed: seed + 11, name: "reef-cliff", grid: NEAR_CLIFF_GRID }),
    cliffWall({ wallX: LEFT_CLIFF_X, facing: 1, seed: seed + 23, name: "cliff-far", grid: FAR_CLIFF_GRID }),
  ];
}

/** Mặt nước nhìn từ dưới: tấm phẳng ở `SURFACE_Y`, pháp tuyến hướng xuống, cửa sổ Snell sáng và gợn theo thời gian. */
export function createSurfaceBelow(time: IUniform<number>): Mesh {
  const material = new ShaderMaterial({
    vertexShader: SURFACE_BELOW_VERTEX,
    fragmentShader: SURFACE_BELOW_FRAGMENT,
    uniforms: fogUniforms(time, { uWindowColor: { value: new Vector3(...SURFACE_COLORS.window) }, uMirrorColor: { value: new Vector3(...SURFACE_COLORS.mirror) } }),
    defines: { SNELL_COS_FROM: ratioToString(SNELL_COS.from), SNELL_COS_TO: ratioToString(SNELL_COS.to) },
    fog: true,
  });
  const surface = new Mesh(new PlaneGeometry(SURFACE_SIZE, SURFACE_SIZE), material);
  surface.rotation.x = Math.PI / 2;
  surface.position.y = SURFACE_Y;
  surface.name = "surface-below";
  surface.frustumCulled = false;
  surface.renderOrder = RENDER_ORDER.surface;
  return surface;
}

/** Nền nước quanh camera: gradient chân trời (màu sương) → lam ngọc phía trên, chàm phía dưới. */
export function createWaterGradient(): Mesh {
  const material = new ShaderMaterial({
    vertexShader: WATER_GRADIENT_VERTEX,
    fragmentShader: WATER_GRADIENT_FRAGMENT,
    uniforms: {
      uHorizon: { value: new Vector3(...toVec3(new Color(DAY_BIEN_FOG.color))) },
      uZenith: { value: new Vector3(...GRADIENT_COLORS.zenith) },
      uAbyss: { value: new Vector3(...GRADIENT_COLORS.abyss) },
      uLightDir: { value: new Vector3(...DAY_BIEN_LIGHT_DIRECTION) },
    },
    side: BackSide,
    depthTest: false,
    depthWrite: false,
  });
  const dome = new Mesh(new SphereGeometry(1, 32, 16), material);
  dome.name = "water-gradient";
  dome.frustumCulled = false;
  dome.renderOrder = RENDER_ORDER.gradient;
  return dome;
}

/** Số tia sáng hiện theo mật độ hạt: tỉ lệ thuận, làm tròn, tối thiểu `MIN_LIGHT_SHAFTS`. */
export function lightShaftsVisible(particleDensity: number): number {
  return Math.min(LIGHT_SHAFT_COUNT, Math.max(MIN_LIGHT_SHAFTS, Math.round(LIGHT_SHAFT_COUNT * particleDensity)));
}

type ShaftPlacement = { top: Vector3; bottom: Vector3; right: Vector3; topHalf: number; bottomHalf: number; strength: number; phase: number };

function shaftPlacements(rand: () => number): ShaftPlacement[] {
  const slantDown = new Vector3(...DAY_BIEN_LIGHT_DIRECTION).multiplyScalar(-(SURFACE_Y - SEABED_Y) / DAY_BIEN_LIGHT_DIRECTION[1]);
  return Array.from({ length: LIGHT_SHAFT_COUNT }, (_, index) => {
    const along = (index * SHAFT.goldenStep) % 1;
    const top = new Vector3(SHAFT.spanX[0] + (SHAFT.spanX[1] - SHAFT.spanX[0]) * along, SURFACE_Y, SHAFT.spanZ[0] + (SHAFT.spanZ[1] - SHAFT.spanZ[0]) * rand());
    const yaw = (rand() - 0.5) * 2 * SHAFT.yawSpread;
    const topHalf = SHAFT.topHalfWidth[0] + (SHAFT.topHalfWidth[1] - SHAFT.topHalfWidth[0]) * rand();
    return { top, bottom: top.clone().add(slantDown), right: new Vector3(Math.cos(yaw), 0, Math.sin(yaw)), topHalf, bottomHalf: topHalf * SHAFT.bottomWiden, strength: SHAFT_STRENGTH_FLOOR + (1 - SHAFT_STRENGTH_FLOOR) * rand(), phase: rand() };
  });
}

function shaftGeometry(placements: readonly ShaftPlacement[]): BufferGeometry {
  const positions = new Float32Array(placements.length * SHAFT_FILL_VERTICES * 3);
  const traits = new Float32Array(placements.length * SHAFT_FILL_VERTICES * 4);
  const indices: number[] = [];
  placements.forEach((shaft, index) => {
    const corners = [
      [shaft.top, -shaft.topHalf, -1, 0],
      [shaft.top, shaft.topHalf, 1, 0],
      [shaft.bottom, -shaft.bottomHalf, -1, 1],
      [shaft.bottom, shaft.bottomHalf, 1, 1],
    ] as const;
    corners.forEach(([anchor, half, across, depth], corner) => {
      const vertex = index * SHAFT_FILL_VERTICES + corner;
      positions.set([anchor.x + shaft.right.x * half, anchor.y, anchor.z + shaft.right.z * half], vertex * 3);
      traits.set([across, depth, shaft.strength, shaft.phase], vertex * 4);
    });
    const base = index * SHAFT_FILL_VERTICES;
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("aShaft", new BufferAttribute(traits, 4));
  geometry.setIndex(indices);
  return geometry;
}

/**
 * Chùm tia sáng xiên từ mặt nước xuống đáy, gộp trong một mesh; `setLightShaftDensity` chọn số tia hiện (tia đầu danh sách rải đều nhất).
 * Là lớp trong suốt đánh dấu `markLayer`: độ mạnh `uStrength` giảm theo mật độ hạt.
 */
export function createLightShafts(seed: number, time: IUniform<number>): Mesh {
  const material = new ShaderMaterial({
    vertexShader: LIGHT_SHAFT_VERTEX,
    fragmentShader: LIGHT_SHAFT_FRAGMENT,
    uniforms: { uTime: time, uStrength: { value: 1 }, uShaftColor: { value: new Vector3(...SHAFT.color) } },
    defines: { SHAFT_FAR: SHAFT.far.toFixed(1) },
    transparent: true,
    blending: AdditiveBlending,
    side: DoubleSide,
    depthWrite: false,
  });
  const shafts = new Mesh(shaftGeometry(shaftPlacements(createRandom(seed + 31))), material);
  shafts.name = "light-shafts";
  shafts.frustumCulled = false;
  shafts.renderOrder = RENDER_ORDER.shafts;
  return markLayer(shafts);
}

/** Đặt số tia hiện và độ mạnh chung theo mật độ hạt `particleDensity`. */
export function setLightShaftDensity(shafts: Mesh, particleDensity: number): void {
  shafts.geometry.setDrawRange(0, lightShaftsVisible(particleDensity) * INDICES_PER_SHAFT);
  const density = Math.min(1, Math.max(0, particleDensity));
  (shafts.material as ShaderMaterial).uniforms.uStrength.value = SHAFT_STRENGTH_FLOOR + (1 - SHAFT_STRENGTH_FLOOR) * density;
}
