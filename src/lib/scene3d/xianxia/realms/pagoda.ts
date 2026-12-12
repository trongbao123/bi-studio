import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
} from "three";
import { WINDOW_FRAGMENT, WINDOW_VERTEX } from "@/lib/scene3d/xianxia/shaders/pagoda.glsl";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const PAGODA_TIERS = 9;

const BASE_EAVE_HALF = 10.5;
const EAVE_SHRINK = 0.75;
const BODY_FRACTION = 0.5;
const BODY_HEIGHT = 2.7;
const ROOF_RISE = 3.4;
const ROOF_LIFT = 1.7;
const ROOF_OVERLAP = 0.4;
const FASCIA_HEIGHT = 0.7;
const GOLD_TRIM = new Color("#e0a838");
const ROOF_GRID = 20;
const ROOF_COURSES = 9;
const BEAM_HEIGHT = 0.4;
const BEAM_FLARE = 0.55;
const PLINTH_STEPS = [{ half: 11.8, height: 1.4 }, { half: 10.9, height: 1.2 }] as const;
const WINDOWS_PER_FACE = 3;
const WINDOW_SIZE = { width: 0.95, height: 1.6 };
const WINDOW_SPREAD = 0.56;
const WINDOW_OFFSET = 0.03;
const LANTERN_RADIUS = 0.42;
const LANTERN_STRETCH = 1.3;
const LANTERN_HANG = 0.85;
const LANTERN_SEGMENTS = { width: 10, height: 8 };
const FINIAL = { stemHeight: 5.2, stemRadius: 0.3, ringCount: 5, ringRadius: 1.0, orbRadius: 0.75 };
const BRACKET = { perFace: 6, width: 0.5, height: 0.5, depth: 0.9 } as const;
const FACE_ANGLES = [0, Math.PI / 2, Math.PI, -Math.PI / 2] as const;
const WALL_COLOR = "#4a0f0c";
const STONE_COLOR = "#2a3045";
const ROOF_TILE_DARK = new Color("#0a3358");
const ROOF_TILE_LIGHT = new Color("#2478b0");
const ROOF_EMISSIVE = new Color("#0a3050");
const GOLD_COLOR = "#d9a53a";
/** HDR (trên ngưỡng bloom) để cửa sổ và đèn lồng toả quầng. */
const WINDOW_GLOW = [2.0, 1.05, 0.35] as const;
const LANTERN_GLOW = [2.6, 1.0, 0.22] as const;
const ORB_GLOW = [3.0, 2.2, 0.8] as const;

/** Nửa bề rộng mái hiên của tầng `tier` (0 = tầng đáy). */
function eaveHalfWidth(tier: number): number {
  return BASE_EAVE_HALF - tier * EAVE_SHRINK;
}

const TIER_PITCH = BODY_HEIGHT + ROOF_RISE * ROOF_OVERLAP;
const PLINTH_HEIGHT = PLINTH_STEPS.reduce((sum, step) => sum + step.height, 0);

function tierBaseY(tier: number): number {
  return PLINTH_HEIGHT + tier * TIER_PITCH;
}

/**
 * Mái cong kiểu Á Đông: mặt chóp vuông lõm dần lên đỉnh, bốn góc hiên vểnh lên `ROOF_LIFT`,
 * đỏ-xanh chia luống ngói bằng màu đỉnh. Gốc ở tâm hiên, mặt phẳng hiên ở y = 0.
 */
function roofGeometry(half: number): BufferGeometry {
  const stride = ROOF_GRID + 1;
  const positions = new Float32Array(stride * stride * 3);
  const colors = new Float32Array(stride * stride * 3);
  const dark = ROOF_TILE_DARK;
  const light = ROOF_TILE_LIGHT;
  for (let row = 0; row < stride; row++) {
    for (let column = 0; column < stride; column++) {
      const u = (column / ROOF_GRID) * 2 - 1;
      const v = (row / ROOF_GRID) * 2 - 1;
      const reach = Math.max(Math.abs(u), Math.abs(v));
      const corner = Math.pow(Math.abs(u) * Math.abs(v), 2.5);
      const sag = Math.pow(1 - reach, 1.7);
      const slot = (row * stride + column) * 3;
      positions[slot] = u * half;
      positions[slot + 1] = ROOF_RISE * sag + ROOF_LIFT * corner * (half / BASE_EAVE_HALF + 0.35);
      positions[slot + 2] = v * half;
      const course = 0.5 + 0.5 * Math.sin(reach * ROOF_COURSES * Math.PI * 2);
      const shade = 0.35 + 0.65 * course;
      const trim = Math.max(smoothstep(0.95, 0.995, reach), hipRidge(u, v) * 0.7);
      colors[slot] = dark.r + (light.r - dark.r) * shade + (GOLD_TRIM.r - dark.r) * trim;
      colors[slot + 1] = dark.g + (light.g - dark.g) * shade + (GOLD_TRIM.g - dark.g) * trim;
      colors[slot + 2] = dark.b + (light.b - dark.b) * shade + (GOLD_TRIM.b - dark.b) * trim;
    }
  }
  const indices: number[] = [];
  for (let row = 0; row < ROOF_GRID; row++) {
    for (let column = 0; column < ROOF_GRID; column++) {
      const a = row * stride + column;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const skirt = addFascia(positions, colors, indices);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(skirt.positions, 3));
  geometry.setAttribute("color", new BufferAttribute(skirt.colors, 3));
  geometry.setIndex(skirt.indices);
  geometry.computeVertexNormals();
  return geometry;
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** 1 trên đường bờ nóc chéo góc (|u| ≈ |v|), giảm dần ra hai bên. */
function hipRidge(u: number, v: number): number {
  return 1 - smoothstep(0.0, 0.045, Math.abs(Math.abs(u) - Math.abs(v)));
}

type RoofBuffers = { positions: Float32Array; colors: Float32Array; indices: number[] };

/** Thêm dải diềm mái (vàng) rủ xuống `FASCIA_HEIGHT` quanh mép hiên để mái có độ dày khi nhìn ngang. */
function addFascia(positions: Float32Array, colors: Float32Array, indices: number[]): RoofBuffers {
  const stride = ROOF_GRID + 1;
  const loop: number[] = [];
  for (let step = 0; step < ROOF_GRID; step++) loop.push(step);
  for (let step = 0; step < ROOF_GRID; step++) loop.push(step * stride + ROOF_GRID);
  for (let step = 0; step < ROOF_GRID; step++) loop.push(ROOF_GRID * stride + ROOF_GRID - step);
  for (let step = 0; step < ROOF_GRID; step++) loop.push((ROOF_GRID - step) * stride);
  const baseCount = positions.length / 3;
  const nextPositions = new Float32Array(positions.length + loop.length * 3);
  const nextColors = new Float32Array(colors.length + loop.length * 3);
  nextPositions.set(positions);
  nextColors.set(colors);
  loop.forEach((source, index) => {
    const slot = (baseCount + index) * 3;
    nextPositions.set([positions[source * 3], positions[source * 3 + 1] - FASCIA_HEIGHT, positions[source * 3 + 2]], slot);
    nextColors.set([GOLD_TRIM.r * 0.8, GOLD_TRIM.g * 0.8, GOLD_TRIM.b * 0.8], slot);
  });
  const nextIndices = [...indices];
  loop.forEach((source, index) => {
    const next = (index + 1) % loop.length;
    nextIndices.push(source, baseCount + index, loop[next], loop[next], baseCount + index, baseCount + next);
  });
  return { positions: nextPositions, colors: nextColors, indices: nextIndices };
}

function box(halfX: number, height: number, halfZ: number, centerY: number): BoxGeometry {
  return new BoxGeometry(halfX * 2, height, halfZ * 2).translate(0, centerY, 0);
}

function mergeOrThrow(parts: BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  if (!merged) throw new Error("Không gộp được hình học tháp");
  return merged;
}

function buildPlinth(): BufferGeometry {
  let elevation = 0;
  const parts = PLINTH_STEPS.map((step) => {
    const part = box(step.half, step.height, step.half, elevation + step.height / 2);
    elevation += step.height;
    return part;
  });
  return mergeOrThrow(parts);
}

/** Hàng đấu củng dưới hiên: khối nhỏ nhô ra đỡ mái, bốn mặt mỗi tầng, tạo nhịp bóng ở chân mái. */
function bracketRow(tier: number): BufferGeometry[] {
  const wall = eaveHalfWidth(tier) * BODY_FRACTION;
  const spacing = (wall * 2) / BRACKET.perFace;
  const y = tierBaseY(tier) + BODY_HEIGHT - BEAM_HEIGHT - BRACKET.height / 2;
  const reach = wall + BEAM_FLARE;
  return FACE_ANGLES.flatMap((angle) =>
    Array.from({ length: BRACKET.perFace }, (_, slot) =>
      new BoxGeometry(BRACKET.width, BRACKET.height, BRACKET.depth)
        .translate((slot + 0.5 - BRACKET.perFace / 2) * spacing, y, reach + BRACKET.depth / 2 - 0.1)
        .rotateY(angle),
    ),
  );
}

function buildTierBodies(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (let tier = 0; tier < PAGODA_TIERS; tier++) {
    const eave = eaveHalfWidth(tier);
    const wall = eave * BODY_FRACTION;
    const base = tierBaseY(tier);
    parts.push(box(wall, BODY_HEIGHT, wall, base + BODY_HEIGHT / 2));
    parts.push(box(wall + BEAM_FLARE, BEAM_HEIGHT, wall + BEAM_FLARE, base + BODY_HEIGHT - BEAM_HEIGHT / 2));
    parts.push(box(wall + BEAM_FLARE * 0.6, BEAM_HEIGHT, wall + BEAM_FLARE * 0.6, base + BEAM_HEIGHT / 2));
    parts.push(...bracketRow(tier));
  }
  return mergeOrThrow(parts);
}

function buildRoofs(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (let tier = 0; tier < PAGODA_TIERS; tier++) {
    parts.push(roofGeometry(eaveHalfWidth(tier)).translate(0, tierBaseY(tier) + BODY_HEIGHT, 0));
  }
  return mergeOrThrow(parts);
}

function buildWindows(): InstancedMesh {
  const material = new ShaderMaterial({ vertexShader: WINDOW_VERTEX, fragmentShader: WINDOW_FRAGMENT, uniforms: { uColor: { value: new Color(...WINDOW_GLOW) } } });
  const mesh = new InstancedMesh(new PlaneGeometry(WINDOW_SIZE.width, WINDOW_SIZE.height), material, PAGODA_TIERS * 4 * WINDOWS_PER_FACE);
  const placer = new Object3D();
  let index = 0;
  for (let tier = 0; tier < PAGODA_TIERS; tier++) {
    const wall = eaveHalfWidth(tier) * BODY_FRACTION;
    for (const angle of FACE_ANGLES) {
      for (let slot = 0; slot < WINDOWS_PER_FACE; slot++) {
        const along = (slot - (WINDOWS_PER_FACE - 1) / 2) * wall * WINDOW_SPREAD;
        const out = wall + WINDOW_OFFSET;
        placer.rotation.y = angle;
        placer.position.set(Math.sin(angle) * out + Math.cos(angle) * along, tierBaseY(tier) + BODY_HEIGHT * 0.48, Math.cos(angle) * out - Math.sin(angle) * along);
        placer.updateMatrix();
        mesh.setMatrixAt(index++, placer.matrix);
      }
    }
  }
  mesh.name = "windows";
  return mesh;
}

function cornerLift(half: number): number {
  return ROOF_LIFT * (half / BASE_EAVE_HALF + 0.35);
}

function buildLanterns(): InstancedMesh {
  const mesh = new InstancedMesh(new SphereGeometry(LANTERN_RADIUS, LANTERN_SEGMENTS.width, LANTERN_SEGMENTS.height), new MeshBasicMaterial({ toneMapped: false }), PAGODA_TIERS * 8);
  (mesh.material as MeshBasicMaterial).color.setRGB(...LANTERN_GLOW);
  const placer = new Object3D();
  placer.scale.set(1, LANTERN_STRETCH, 1);
  let index = 0;
  for (let tier = 0; tier < PAGODA_TIERS; tier++) {
    const eave = eaveHalfWidth(tier) * 0.97;
    const edgeY = tierBaseY(tier) + BODY_HEIGHT;
    const cornerY = edgeY + cornerLift(eaveHalfWidth(tier)) - LANTERN_HANG;
    const mids = [[eave, 0], [-eave, 0], [0, eave], [0, -eave]];
    const corners = [[eave, eave], [-eave, eave], [eave, -eave], [-eave, -eave]];
    for (const [x, z] of mids) {
      placer.position.set(x, edgeY - LANTERN_HANG * 0.6, z);
      placer.updateMatrix();
      mesh.setMatrixAt(index++, placer.matrix);
    }
    for (const [x, z] of corners) {
      placer.position.set(x, cornerY, z);
      placer.updateMatrix();
      mesh.setMatrixAt(index++, placer.matrix);
    }
  }
  mesh.name = "lanterns";
  return mesh;
}

function buildFinial(): Group {
  const group = new Group();
  const topY = tierBaseY(PAGODA_TIERS - 1) + BODY_HEIGHT + ROOF_RISE * 0.9;
  const goldMaterial = new MeshStandardMaterial({ color: GOLD_COLOR, metalness: 0.85, roughness: 0.35 });
  const stem = new Mesh(new CylinderGeometry(FINIAL.stemRadius * 0.6, FINIAL.stemRadius, FINIAL.stemHeight, 10), goldMaterial);
  stem.position.y = topY + FINIAL.stemHeight / 2;
  group.add(stem);
  const ringGeometry = new CylinderGeometry(FINIAL.ringRadius, FINIAL.ringRadius * 0.8, 0.22, 16);
  for (let ring = 0; ring < FINIAL.ringCount; ring++) {
    const scale = 1 - ring * 0.17;
    const mesh = new Mesh(ringGeometry, goldMaterial);
    mesh.position.y = topY + 0.7 + ring * 0.8;
    mesh.scale.set(scale, 1, scale);
    group.add(mesh);
  }
  const orbMaterial = new MeshBasicMaterial({ toneMapped: false });
  orbMaterial.color.setRGB(...ORB_GLOW);
  const orb = new Mesh(new SphereGeometry(FINIAL.orbRadius, 16, 12), orbMaterial);
  orb.position.y = topY + FINIAL.stemHeight + FINIAL.orbRadius * 0.6;
  group.add(orb);
  return group;
}

/**
 * Tháp chùa 9 tầng dựng thủ tục (gốc ở tâm đáy, y = 0): bệ đá, thân đỏ + dầm, mái cong ngói xanh, cửa sổ và đèn lồng phát sáng, đỉnh vàng.
 *
 * @remarks Một vài lệnh vẽ: các phần cùng vật liệu được gộp, cửa sổ và đèn lồng là `InstancedMesh`. Các mesh dùng chung geometry/material
 * với bản lật mặt hồ nên người gọi dispose theo tập duy nhất.
 */
export function createPagoda(): Group {
  const group = new Group();
  group.name = "pagoda";
  const stone = new Mesh(buildPlinth(), new MeshStandardMaterial({ color: STONE_COLOR, roughness: 0.85, metalness: 0.05 }));
  const walls = new Mesh(buildTierBodies(), new MeshStandardMaterial({ color: WALL_COLOR, roughness: 0.7, metalness: 0.05 }));
  const roofs = new Mesh(buildRoofs(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.25, side: DoubleSide, emissive: ROOF_EMISSIVE, emissiveIntensity: 0.3 }));
  group.add(stone, walls, roofs, buildWindows(), buildLanterns(), buildFinial());
  return group;
}
