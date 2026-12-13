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
  LIGHT_FALLOFF,
  RIGHT_CLIFF_X,
  SEABED_Y,
  seabedHeight,
  SURFACE_Y,
} from "@/lib/scene3d/xianxia/realms/day-bien-layout";
import { rockTone, withMoonRim } from "@/lib/scene3d/xianxia/realms/island-dressing";
import { markLayer } from "@/lib/scene3d/xianxia/realms/particles";
import { sharedAsset } from "@/lib/scene3d/xianxia/realms/shared-assets";
import {
  glslFloat,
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

const SEABED = { size: 360, cells: 80, centerZ: -90, sand: new Color("#5a9487"), silt: new Color("#2f6f72"), warm: new Color("#b88a6a") } as const;
const WARM_NOISE = { scale: 0.05, offset: 40, from: 0.95, to: 1.25, share: 0.55 } as const;
const SEABED_LIGHT = { sun: [0.55, 0.72, 0.72], ambient: [0.12, 0.22, 0.27] } as const;
const SILT_NOISE_SCALE = 0.11;
const SILT_START = 0.7;
const SILT_END = 1.2;
const CLIFF = { nearZ: 30, farZ: -200, floorY: -14, relief: 9, lean: 6, massScale: { z: 0.04, y: 0.06 }, cragScale: { z: 0.22, y: 0.3 }, cragDepth: 1.3, ledgeCount: 0.1, ledgeDepth: 4.2 } as const;
const CLIFF_FLOOR_COLOR = new Color("#03121b");
const CLIFF_CREST_COLOR = new Color("#14516a");
const CLIFF_ALGAE_COLOR = new Color("#1f7b66");
const ALGAE_BAND = 14;
const ALGAE_MIN_FACING = 0.2;
const SURFACE_SIZE = 1600;
const SNELL_COS = { from: 0.3, to: 0.55 } as const;
const SURFACE_COLORS = { window: [0.08, 0.3, 0.4], mirror: [0.015, 0.13, 0.19] } as const;
const GRADIENT_COLORS = { zenith: [0.012, 0.12, 0.18], abyss: [0.004, 0.03, 0.06] } as const;
const SHAFT = { far: 150, color: [0.16, 0.38, 0.44], topHalfWidth: [3.5, 7], bottomWiden: 2.2, yawSpread: 0.5, spanX: [-55, 40], spanZ: [-120, -24], goldenStep: 0.618034 } as const;
const SHAFT_FILL_VERTICES = 4;
const RENDER_ORDER = { gradient: -10, surface: -5, shafts: 3 } as const;

/** Bộ đệm màu dùng chung khi tô đỉnh lúc dựng, tránh cấp phát một màu cho mỗi đỉnh. */
const scratchColor = new Color();

const toVec3 = (color: Color): [number, number, number] => [color.r, color.g, color.b];

function fogUniforms(time: IUniform<number>, extra: Record<string, IUniform>): Record<string, IUniform> {
  return { ...UniformsUtils.merge([UniformsLib.fog]), uTime: time, ...extra };
}

const smoothstep = (from: number, to: number, value: number): number => MathUtils.smoothstep(value, from, to);

/** Lưới đáy cát: phẳng nhấc theo `seabedHeight`, tô cát xanh ngọc xen vệt bùn tối. Thuần dữ liệu, không phụ thuộc seed. */
function seabedGeometry(): BufferGeometry {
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
  return geometry;
}

const SEABED_GEOMETRY_KEY = "day-bien-seabed-geometry";

/** Đáy cát lượn sóng; lưới dùng chung giữa các lần dựng cõi (`sharedAsset`), vật liệu riêng từng lần. */
export function createSeabed(time: IUniform<number>): Mesh {
  const geometry = sharedAsset(SEABED_GEOMETRY_KEY, seabedGeometry);
  const material = new ShaderMaterial({
    vertexShader: SEABED_VERTEX,
    fragmentShader: SEABED_FRAGMENT,
    uniforms: fogUniforms(time, {
      uLightDir: { value: new Vector3(...DAY_BIEN_LIGHT_DIRECTION) },
      uSunColor: { value: new Vector3(...SEABED_LIGHT.sun) },
      uAmbientColor: { value: new Vector3(...SEABED_LIGHT.ambient) },
    }),
    defines: { SURFACE_Y: glslFloat(SURFACE_Y), LIGHT_FALLOFF: glslFloat(LIGHT_FALLOFF) },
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

const CLIFF_FLAT_VERTICES = 6;
const CLIFF_FLOATS = 3;
const ALGAE_STRENGTH = 0.6;
const ALGAE_FACING_BIAS = 0.35;

/** Màu gốc của vách tại (x, y, z): tối ở chân, sáng dần về mặt nước, nhân vân đá. Trả về bộ đệm dùng chung `scratchColor`. */
function cliffBaseColor(x: number, y: number, z: number): Color {
  const height = smoothstep(CLIFF.floorY, SURFACE_Y, y);
  return scratchColor.copy(CLIFF_FLOOR_COLOR).lerp(CLIFF_CREST_COLOR, height).multiplyScalar(rockTone(x, y, z));
}

/** Mức rêu lục (0..0,6): chỉ ở dải thấp và nơi mặt vách hướng lên (`normalY` của mặt nhìn thấy). */
function algaeLevel(y: number, normalY: number): number {
  const lowBand = 1 - smoothstep(SEABED_Y, SEABED_Y + ALGAE_BAND, y);
  return lowBand * smoothstep(ALGAE_MIN_FACING, 1, normalY + ALGAE_FACING_BIAS) * ALGAE_STRENGTH;
}

/** Cao độ (y) của hàng lưới `row`. */
function cliffRowY(row: number, rows: number): number {
  return CLIFF.floorY + ((SURFACE_Y + 6 - CLIFF.floorY) * row) / rows;
}

/** Độ lệch ngang của mặt vách (dương = về phía trạm): khối lớn, gồ nhỏ, bậc đá và độ chồm tăng theo độ cao. */
function cliffOffset(z: number, y: number, seed: number): number {
  const mass = fbm2(z * CLIFF.massScale.z + seed, y * CLIFF.massScale.y) - 0.5;
  const crag = fbm2(z * CLIFF.cragScale.z, y * CLIFF.cragScale.y + seed) - 0.5;
  const tier = fract(y * CLIFF.ledgeCount + 2 * fbm2(z * 0.03, y * 0.02 + seed));
  const lean = CLIFF.lean * smoothstep(SEABED_Y, SURFACE_Y, y);
  return CLIFF.relief * 2 * mass + CLIFF.cragDepth * 2 * crag + CLIFF.ledgeDepth * tier * tier + lean;
}

/** Lưới đỉnh (x, y, z) của vách, hàng theo y tăng dần, cột theo z giảm dần. */
function cliffGridPositions({ wallX, facing, seed, grid }: CliffSpec): Float32Array {
  const { columns, rows } = grid;
  const positions = new Float32Array((columns + 1) * (rows + 1) * CLIFF_FLOATS);
  for (let row = 0; row <= rows; row += 1) {
    const y = cliffRowY(row, rows);
    for (let column = 0; column <= columns; column += 1) {
      const z = CLIFF.nearZ + ((CLIFF.farZ - CLIFF.nearZ) * column) / columns;
      positions.set([wallX + cliffOffset(z, y, seed) * facing, y, z], (row * (columns + 1) + column) * CLIFF_FLOATS);
    }
  }
  return positions;
}

/** Chỉ số lưới của sáu đỉnh (hai tam giác) của ô tại `corner`, thứ tự đỉnh quay pháp tuyến về phía trạm (`facing`: +1 mặt quay +x, −1 mặt quay −x). */
function cellCorners(corner: number, stride: number, facing: 1 | -1): readonly number[] {
  const nextRow = corner + stride;
  return facing > 0 ? [corner, corner + 1, nextRow, corner + 1, nextRow + 1, nextRow] : [corner, nextRow, corner + 1, corner + 1, nextRow, nextRow + 1];
}

/** Mặt đá phẳng từng tam giác: đỉnh tách riêng, pháp tuyến phẳng, màu gốc lấy từ đỉnh lưới và rêu theo pháp tuyến mặt. */
function cliffGeometry(spec: CliffSpec): BufferGeometry {
  const { columns, rows } = spec.grid;
  const stride = columns + 1;
  const grid = cliffGridPositions(spec);
  const base = new Float32Array(grid.length);
  for (let vertex = 0; vertex < grid.length / CLIFF_FLOATS; vertex += 1) {
    const at = vertex * CLIFF_FLOATS;
    const color = cliffBaseColor(grid[at], grid[at + 1], grid[at + 2]);
    base.set([color.r, color.g, color.b], at);
  }
  const cells = columns * rows;
  const corners = new Uint32Array(cells * CLIFF_FLAT_VERTICES);
  for (let cell = 0; cell < cells; cell += 1) corners.set(cellCorners(Math.floor(cell / columns) * stride + (cell % columns), stride, spec.facing), cell * CLIFF_FLAT_VERTICES);
  const positions = new Float32Array(corners.length * CLIFF_FLOATS);
  const normals = new Float32Array(corners.length * CLIFF_FLOATS);
  const colors = new Float32Array(corners.length * CLIFF_FLOATS);
  for (let triangle = 0; triangle < corners.length; triangle += 3) {
    const [first, second, third] = [corners[triangle] * CLIFF_FLOATS, corners[triangle + 1] * CLIFF_FLOATS, corners[triangle + 2] * CLIFF_FLOATS];
    const [ax, ay, az] = [grid[second] - grid[first], grid[second + 1] - grid[first + 1], grid[second + 2] - grid[first + 2]];
    const [bx, by, bz] = [grid[third] - grid[first], grid[third + 1] - grid[first + 1], grid[third + 2] - grid[first + 2]];
    const [nx, ny, nz] = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
    const length = Math.hypot(nx, ny, nz) || 1;
    for (const [slot, source] of [first, second, third].entries()) {
      const at = (triangle + slot) * CLIFF_FLOATS;
      positions.set([grid[source], grid[source + 1], grid[source + 2]], at);
      normals.set([nx / length, ny / length, nz / length], at);
      const algae = algaeLevel(grid[source + 1], ny / length);
      colors.set([base[source] + (CLIFF_ALGAE_COLOR.r - base[source]) * algae, base[source + 1] + (CLIFF_ALGAE_COLOR.g - base[source + 1]) * algae, base[source + 2] + (CLIFF_ALGAE_COLOR.b - base[source + 2]) * algae], at);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, CLIFF_FLOATS));
  geometry.setAttribute("normal", new BufferAttribute(normals, CLIFF_FLOATS));
  geometry.setAttribute("color", new BufferAttribute(colors, CLIFF_FLOATS));
  return geometry;
}

/** Một vách: x của mặt vách, hướng mặt vách, hạt giống, tên mesh và số ô lưới (z × y). */
type CliffSpec = { wallX: number; facing: 1 | -1; seed: number; name: string; grid: { columns: number; rows: number } };

const NEAR_CLIFF_GRID = { columns: 110, rows: 44 } as const;
const FAR_CLIFF_GRID = { columns: 48, rows: 22 } as const;

/**
 * Một mặt vách vực dựng từ lưới (z, y): mặt đá gồ ghề theo nhiễu vân dọc, nghiêng chồm về phía trạm khi lên cao.
 * `facing` = +1 khi vách bên trái (mặt quay về +x), −1 khi bên phải.
 */
function cliffWall(spec: CliffSpec): Mesh {
  const mesh = new Mesh(sharedAsset(`day-bien-cliff:${spec.name}:${spec.seed}`, () => cliffGeometry(spec)), withMoonRim({ vertexColors: true, roughness: 0.92, metalness: 0.02, side: DoubleSide }));
  mesh.name = spec.name;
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
    defines: { SNELL_COS_FROM: glslFloat(SNELL_COS.from), SNELL_COS_TO: glslFloat(SNELL_COS.to) },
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
    defines: { SHAFT_FAR: glslFloat(SHAFT.far) },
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
