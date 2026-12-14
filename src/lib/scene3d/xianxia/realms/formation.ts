import {
  AdditiveBlending,
  Color,
  CylinderGeometry,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
  type IUniform,
} from "three";
import type { Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import type { RenderQuality } from "@/lib/scene3d/xianxia/quality";
import { disposeTrees } from "@/lib/scene3d/xianxia/realms/dispose-trees";
import { createDriftTable, type DriftMotion, type DriftTable } from "@/lib/scene3d/xianxia/realms/drift-table";
import { markLayer, markParticles, visibleCount, type Atmosphere, type Box } from "@/lib/scene3d/xianxia/realms/particles";
import { getRuneAtlas, RUNE_ATLAS } from "@/lib/scene3d/xianxia/realms/rune-atlas";
import type { Rgb } from "@/lib/scene3d/xianxia/realms/realm-look";
import { TRAN_PHAP_CENTER } from "@/lib/scene3d/xianxia/realms/tran-phap-layout";
import { FORMATION_FRAGMENT, FORMATION_VERTEX, PILLAR_FRAGMENT, PILLAR_VERTEX, SIGIL_FRAGMENT, SIGIL_SHADER, SIGIL_VERTEX } from "@/lib/scene3d/xianxia/shaders/formation.glsl";

/** Một vòng phù văn: bán kính tâm dải, bề rộng dải, tốc độ xoay (rad/s, dấu = chiều), số ô chữ và màu (HDR, chạm bloom). */
export type FormationRing = { radius: number; width: number; speed: number; glyphs: number; color: Rgb };

const GOLD: Rgb = [1.7, 1.2, 0.4];
const BLUE: Rgb = [0.35, 1.0, 1.7];

/** Bốn vòng đồng tâm xen vàng và lam, bán kính tăng dần, vòng kề nhau xoay ngược chiều, đều chậm (≤ 0,12 rad/s). */
export const FORMATION_RINGS: readonly FormationRing[] = [
  { radius: 9, width: 3, speed: 0.1, glyphs: 19, color: GOLD },
  { radius: 17, width: 3.4, speed: -0.07, glyphs: 31, color: BLUE },
  { radius: 25, width: 3.9, speed: 0.05, glyphs: 40, color: GOLD },
  { radius: 33, width: 4.4, speed: -0.04, glyphs: 47, color: BLUE },
];

/** Góc xoay (rad) của vòng `ring` tại `tSec`: thuần theo thời gian tuyệt đối, không tích phân. */
export function formationAngle(ring: FormationRing, tSec: number): number {
  return ring.speed * tSec;
}

export const SIGIL_COUNT = 24;
/** Số nút cột sáng quanh trận (đỉnh lục giác) và bán kính đặt chúng từ tâm trận. */
export const FORMATION_NODE_COUNT = 6;
export const FORMATION_NODE_RADIUS = 43;

const SIGIL_HALF_EXTENT = 41;
/** Hộp ấn phù văn trong toạ độ cục bộ của trận (gốc ở tâm trận): từ mặt bệ lên cao quá đỉnh cột nút. */
export const SIGIL_BOX: Box = { min: [-SIGIL_HALF_EXTENT, 1, -SIGIL_HALF_EXTENT], max: [SIGIL_HALF_EXTENT, 80, SIGIL_HALF_EXTENT] };
/** Ấn phù văn nổi chậm (đơn vị/s); không lắc ngang vì chuyển động ngang là xoay quanh trục. */
export const SIGIL_MOTION: DriftMotion = { speed: { min: 0.8, max: 1.6 }, sway: 0 };

const SIGIL_SPIN = 0.15;
const SIGIL_SIZE = [1, 1.9] as const;
const SIGIL_SEED_OFFSET = SIGIL_COUNT;
const SEAL_RING: FormationRing = { radius: 38, width: 3.2, speed: 0, glyphs: 83, color: [0.9, 0.62, 0.22] };
const RING_LIFT = 0.2;
const SEAL_LIFT = 0.08;
const RING_SEGMENTS = 192;
const RING_SALT_STRIDE = 7;
const OBELISK = { radiusTop: 0.9, radiusBottom: 1.5, height: 9, sides: 6, color: "#1a2a45", roughness: 0.8 } as const;
const ORB = { radius: 1.1, widthSegments: 12, heightSegments: 8, color: [2.4, 1.7, 0.6] } as const;
const PILLAR = { nodeWidth: 2.2, nodeHeight: 62, axisWidth: 4.4, axisHeight: 105, sides: 24, strength: 0.75, densityFloor: 0.5, unitRadius: 0.5, unitHeight: 1 } as const;
const PILLAR_GOLD = [1.5, 1.1, 0.4] as const;
const PILLAR_BLUE = [0.35, 0.95, 1.6] as const;
const RENDER_ORDER = { rings: 1, pillars: 2, sigils: 3 } as const;
const AXES = 3;
const HALF = 0.5;

function ringMaterial(ring: FormationRing, index: number, time: IUniform<number>): ShaderMaterial {
  const uniforms = {
    uAtlas: { value: getRuneAtlas() },
    uCells: { value: RUNE_ATLAS.cells },
    uTime: time,
    uGlyphs: { value: ring.glyphs },
    uInner: { value: ring.radius - ring.width * HALF },
    uOuter: { value: ring.radius + ring.width * HALF },
    uSalt: { value: index * RING_SALT_STRIDE },
    uColor: { value: new Color(...ring.color) },
  };
  const material = new ShaderMaterial({ vertexShader: FORMATION_VERTEX, fragmentShader: FORMATION_FRAGMENT, uniforms, transparent: true, blending: AdditiveBlending, depthWrite: false });

  return material;
}

function createRingMesh(ring: FormationRing, index: number, time: IUniform<number>): Mesh {
  const inner = ring.radius - ring.width * HALF;
  const outer = ring.radius + ring.width * HALF;
  const geometry = new RingGeometry(inner, outer, RING_SEGMENTS, 1).rotateX(-Math.PI * HALF);
  const mesh = new Mesh(geometry, ringMaterial(ring, index, time));
  mesh.frustumCulled = false;
  mesh.renderOrder = RENDER_ORDER.rings;

  return mesh;
}

function createRings(time: IUniform<number>): Mesh[] {
  const rings = FORMATION_RINGS.map((ring, index) => createRingMesh(ring, index, time));
  for (const [index, mesh] of rings.entries()) {
    mesh.name = `formation-ring-${index}`;
    mesh.position.y = RING_LIFT;
  }

  return rings;
}

function createSeal(time: IUniform<number>): Mesh {
  const seal = createRingMesh(SEAL_RING, FORMATION_RINGS.length, time);
  seal.name = "formation-seal";
  seal.position.y = SEAL_LIFT;

  return seal;
}

function nodePosition(index: number): Vec3 {
  const angle = (index / FORMATION_NODE_COUNT) * Math.PI * 2;

  return [Math.cos(angle) * FORMATION_NODE_RADIUS, 0, Math.sin(angle) * FORMATION_NODE_RADIUS];
}

function createObelisks(): Mesh[] {
  const placer = new Matrix4();
  const stoneGeometry = new CylinderGeometry(OBELISK.radiusTop, OBELISK.radiusBottom, OBELISK.height, OBELISK.sides).translate(0, OBELISK.height * HALF, 0);
  const stoneMaterial = new MeshStandardMaterial({ color: OBELISK.color, roughness: OBELISK.roughness, flatShading: true });
  const stone = new InstancedMesh(stoneGeometry, stoneMaterial, FORMATION_NODE_COUNT);
  const orbGeometry = new SphereGeometry(ORB.radius, ORB.widthSegments, ORB.heightSegments);
  const orbColor = new Color(...ORB.color);
  const orbMaterial = new MeshBasicMaterial({ color: orbColor, toneMapped: false });
  const orbs = new InstancedMesh(orbGeometry, orbMaterial, FORMATION_NODE_COUNT);
  for (let index = 0; index < FORMATION_NODE_COUNT; index += 1) {
    const [x, , z] = nodePosition(index);
    stone.setMatrixAt(index, placer.makeTranslation(x, 0, z));
    orbs.setMatrixAt(index, placer.makeTranslation(x, OBELISK.height + ORB.radius, z));
  }
  stone.name = "formation-obelisks";
  orbs.name = "formation-orbs";
  stone.frustumCulled = false;
  orbs.frustumCulled = false;

  return [stone, orbs];
}

function pillarMaterial(): ShaderMaterial {
  const uniforms = { uTime: { value: 0 }, uStrength: { value: PILLAR.strength }, uGold: { value: new Color(...PILLAR_GOLD) }, uBlue: { value: new Color(...PILLAR_BLUE) } };
  const material = new ShaderMaterial({ vertexShader: PILLAR_VERTEX, fragmentShader: PILLAR_FRAGMENT, uniforms, transparent: true, blending: AdditiveBlending, depthWrite: false });

  return material;
}

function placePillars(mesh: InstancedMesh): void {
  const placer = new Matrix4();
  const scale = new Vector3();
  const base = new Vector3();
  for (let index = 0; index < FORMATION_NODE_COUNT; index += 1) {
    const [x, , z] = nodePosition(index);
    base.set(x, OBELISK.height, z);
    scale.set(PILLAR.nodeWidth, PILLAR.nodeHeight, PILLAR.nodeWidth);
    mesh.setMatrixAt(index, placer.compose(base, mesh.quaternion.identity(), scale));
  }
  base.set(0, RING_LIFT, 0);
  scale.set(PILLAR.axisWidth, PILLAR.axisHeight, PILLAR.axisWidth);
  mesh.setMatrixAt(FORMATION_NODE_COUNT, placer.compose(base, mesh.quaternion.identity(), scale));
}

function createPillars(): InstancedMesh {
  const geometry = new CylinderGeometry(PILLAR.unitRadius, PILLAR.unitRadius, PILLAR.unitHeight, PILLAR.sides, 1, true).translate(0, PILLAR.unitHeight * HALF, 0);
  const mesh = new InstancedMesh(geometry, pillarMaterial(), FORMATION_NODE_COUNT + 1);
  placePillars(mesh);
  mesh.name = "formation-pillars";
  mesh.frustumCulled = false;
  mesh.renderOrder = RENDER_ORDER.pillars;

  return markLayer(mesh) as InstancedMesh;
}

/**
 * Vị trí ấn phù văn `index` tại `tSec`: hàm CPU song sinh của `SIGIL_VERTEX` (cùng hằng số), chỉ dùng trong test.
 * Nổi lên theo `mod` trong hộp và xoay quanh trục giữa hộp, bán kính lấy từ phase trong `[radiusMin, radiusMax]`.
 */
export function sigilPosition(table: DriftTable, index: number, tSec: number, out: Vec3): Vec3 {
  const height = SIGIL_BOX.max[1] - SIGIL_BOX.min[1];
  const axisX = (SIGIL_BOX.min[0] + SIGIL_BOX.max[0]) * HALF;
  const axisZ = (SIGIL_BOX.min[2] + SIGIL_BOX.max[2]) * HALF;
  const rise = MathUtils.euclideanModulo(table.starts[index * AXES + 1] - SIGIL_BOX.min[1] + table.speeds[index] * tSec, height);
  const phase = table.phases[index];
  const radius = MathUtils.lerp(SIGIL_SHADER.radiusMin, SIGIL_SHADER.radiusMax, (phase * SIGIL_SHADER.radiusStride) % 1);
  const startAngle = Math.atan2(table.starts[index * AXES + 2] - axisZ, table.starts[index * AXES] - axisX);
  const turn = startAngle + tSec * SIGIL_SPIN * (SIGIL_SHADER.spinBase + SIGIL_SHADER.spinSpread * phase);
  out[0] = axisX + radius * Math.cos(turn);
  out[1] = SIGIL_BOX.min[1] + rise;
  out[2] = axisZ + radius * Math.sin(turn);

  return out;
}

function sigilMaterial(time: IUniform<number>): ShaderMaterial {
  const uniforms = {
    uAtlas: { value: getRuneAtlas() },
    uCells: { value: RUNE_ATLAS.cells },
    uTime: time,
    uBoxMin: { value: new Vector3(...SIGIL_BOX.min) },
    uBoxHeight: { value: SIGIL_BOX.max[1] - SIGIL_BOX.min[1] },
    uAxis: { value: new Vector2((SIGIL_BOX.min[0] + SIGIL_BOX.max[0]) * HALF, (SIGIL_BOX.min[2] + SIGIL_BOX.max[2]) * HALF) },
    uRadius: { value: new Vector2(SIGIL_SHADER.radiusMin, SIGIL_SHADER.radiusMax) },
    uSpin: { value: SIGIL_SPIN },
    uSize: { value: new Vector2(...SIGIL_SIZE) },
    uGold: { value: new Color(...PILLAR_GOLD) },
    uBlue: { value: new Color(...PILLAR_BLUE) },
  };
  const material = new ShaderMaterial({ vertexShader: SIGIL_VERTEX, fragmentShader: SIGIL_FRAGMENT, uniforms, transparent: true, blending: AdditiveBlending, depthWrite: false });

  return material;
}

function createSigils(seed: number, time: IUniform<number>): InstancedMesh {
  const table = createDriftTable(seed + SIGIL_SEED_OFFSET, SIGIL_COUNT, SIGIL_BOX, SIGIL_MOTION);
  const geometry = new PlaneGeometry(2, 2);
  geometry.setAttribute("aStart", new InstancedBufferAttribute(table.starts, AXES));
  geometry.setAttribute("aSpeed", new InstancedBufferAttribute(table.speeds, 1));
  geometry.setAttribute("aPhase", new InstancedBufferAttribute(table.phases, 1));
  const mesh = markParticles(new InstancedMesh(geometry, sigilMaterial(time), SIGIL_COUNT), SIGIL_COUNT);
  mesh.name = "sigils";
  mesh.frustumCulled = false;
  mesh.renderOrder = RENDER_ORDER.sigils;

  return mesh;
}

/** Tham số dựng trận pháp: hạt giống cho ấn phù văn và uniform thời gian dùng chung của cõi. */
export type FormationOptions = { seed: number; time: IUniform<number> };

/**
 * Trận pháp: bốn vòng phù văn đồng tâm xoay chậm ngược chiều (chữ lấy từ atlas phù văn dùng chung, nhịp sáng chạy vòng) cùng vòng ấn khắc cố định trên mặt bệ,
 * sáu bia đá ở các nút có cột sáng dọc cùng cột trục giữa trận, và 24 ấn phù văn vàng–lam xoáy lên quanh trận. Nhóm đặt tại `TRAN_PHAP_CENTER`; mọi chuyển động là hàm thuần của `tSec`.
 *
 * @param opts.seed Hạt giống cho điểm xuất phát của ấn phù văn.
 * @param opts.time Uniform thời gian dùng chung của cõi; `update` đặt lại bằng `tSec`.
 * @remarks `update` chỉ ghi góc xoay vòng và uniform, không cấp phát. `dispose` không đụng atlas dùng chung (chủ sở hữu là `shared-assets`).
 */
export function createFormation(opts: FormationOptions): Atmosphere {
  const group = new Group();
  group.name = "formation";
  group.position.set(...TRAN_PHAP_CENTER);
  const rings = createRings(opts.time);
  const pillars = createPillars();
  const sigils = createSigils(opts.seed, opts.time);
  group.add(...rings, createSeal(opts.time), ...createObelisks(), pillars, sigils);
  const pillarUniforms = (pillars.material as ShaderMaterial).uniforms;
  const update = (tSec: number): void => {
    opts.time.value = tSec;
    pillarUniforms.uTime.value = tSec;
    for (let index = 0; index < rings.length; index++) rings[index].rotation.y = formationAngle(FORMATION_RINGS[index], tSec);
  };
  update(0);
  const setQuality = (quality: RenderQuality): void => {
    sigils.count = visibleCount(SIGIL_COUNT, quality.particleDensity);
    pillarUniforms.uStrength.value = PILLAR.strength * (PILLAR.densityFloor + (1 - PILLAR.densityFloor) * quality.particleDensity);
  };

  const dispose = (): void => disposeTrees([group]);

  return { group, update, setQuality, dispose };
}
