import { BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, Group, InstancedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, ShaderMaterial, SphereGeometry, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { roofMaterial } from "@/lib/scene3d/xianxia/realms/pagoda";
import { cornerLift, FACE_ANGLES, ROOF_OVERLAP, ROOF_RISE } from "@/lib/scene3d/xianxia/realms/pagoda-layout";
import { roofGeometry } from "@/lib/scene3d/xianxia/realms/pagoda-roof";
import { sharedAsset } from "@/lib/scene3d/xianxia/realms/shared-assets";
import { WINDOW_FRAGMENT, WINDOW_VERTEX } from "@/lib/scene3d/xianxia/shaders/pagoda.glsl";

/** Một tầng của điện: nửa cạnh mái hiên, nửa cạnh thân tường, chiều cao thân, số cửa sổ mỗi mặt và khoảng cách giữa hai cửa (theo nửa cạnh tường, né cột giữa). */
type HallTier = { eave: number; wall: number; body: number; windows: number; windowSpacing: number };

const HALL_TIERS: readonly HallTier[] = [
  { eave: 15, wall: 8.4, body: 3.6, windows: 4, windowSpacing: 0.55 },
  { eave: 10.8, wall: 5.8, body: 3.2, windows: 3, windowSpacing: 0.8 },
];
const PLINTH_STEPS = [{ half: 17.6, height: 1.0 }, { half: 16.2, height: 1.0 }] as const;
const BEAM = { height: 0.45, flare: 0.6, baseFlareRatio: 0.6 } as const;
const PILLAR = { corner: 0.34, mid: 0.24, outset: 0.16, segments: 8, midSpread: 0.5 } as const;
const HORN = { length: 2.2, radius: 0.34, segments: 6, tilt: 0.6, ballRadius: 0.4, ballSegments: { width: 6, height: 4 }, ballSink: 0.05, rootSink: 0.1 } as const;
const FINIAL = { stemHeight: 4.4, stemRadius: 0.3, stemTaper: 0.6, stemSegments: 10, orbRadius: 0.8, orbSegments: { width: 16, height: 12 }, orbSink: 0.6, ridgeRatio: 0.9 } as const;
const STAIR = { steps: 5, width: 6, run: 1 } as const;
const WINDOW_SIZE = { width: 1.3, height: 2.1 } as const;
const WINDOW_OFFSET = 0.03;
const WINDOW_LEVEL = 0.46;
const LANTERN = { radius: 0.5, stretch: 1.3, hang: 0.9, midHangRatio: 0.6, eaveInset: 0.96, spread: 0.9, segments: { width: 8, height: 6 } } as const;
const LANTERNS_PER_SIDE = 2;
const WALL_COLOR = "#2c0907";
const PILLAR_COLOR = "#b3241a";
const STONE_COLOR = "#3a4262";
const GOLD_COLOR = "#ffc23c";
const GOLD_EMISSIVE = "#8a5a10";
/** HDR (trên ngưỡng bloom) để cửa sổ, đèn lồng và ngọc đỉnh toả quầng. */
const WINDOW_GLOW = [2.1, 1.1, 0.38] as const;
const LANTERN_GLOW = [2.6, 1.0, 0.22] as const;
const ORB_GLOW = [3.0, 2.2, 0.8] as const;
const SHARED_KEYS = { plinth: "library-pavilion:plinth", walls: "library-pavilion:walls", roofs: "library-pavilion:roofs", pillars: "library-pavilion:pillars", horns: "library-pavilion:horns" } as const;
const CORNERS = [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const;

function mergeOrThrow(parts: BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  if (!merged) throw new Error("Không gộp được hình học thư các");
  return merged;
}

function box(halfX: number, height: number, halfZ: number, centerY: number): BoxGeometry {
  return new BoxGeometry(halfX * 2, height, halfZ * 2).translate(0, centerY, 0);
}

/** Cao độ sàn thân của từng tầng: tầng sau đứng lên mái tầng trước, chồng lên nhau `ROOF_OVERLAP` chiều cao mái như tháp. */
function tierBases(): number[] {
  const plinthHeight = PLINTH_STEPS.reduce((sum, step) => sum + step.height, 0);
  const bases = [plinthHeight];
  for (const tier of HALL_TIERS.slice(0, -1)) bases.push(bases[bases.length - 1] + tier.body + ROOF_RISE * ROOF_OVERLAP);
  return bases;
}

const TIER_BASES = tierBases();

function buildPlinth(): BufferGeometry {
  let elevation = 0;
  const parts: BufferGeometry[] = PLINTH_STEPS.map((step) => {
    const part = box(step.half, step.height, step.half, elevation + step.height / 2);
    elevation += step.height;
    return part;
  });
  const front = PLINTH_STEPS[0].half;
  for (let step = 0; step < STAIR.steps; step += 1) {
    const top = elevation * (1 - (step + 1) / (STAIR.steps + 1));
    parts.push(new BoxGeometry(STAIR.width, top, STAIR.run).translate(0, top / 2, front + STAIR.run / 2 + step * STAIR.run));
  }
  return mergeOrThrow(parts);
}

function buildWalls(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  HALL_TIERS.forEach((tier, index) => {
    const base = TIER_BASES[index];
    parts.push(box(tier.wall, tier.body, tier.wall, base + tier.body / 2));
    parts.push(box(tier.wall + BEAM.flare, BEAM.height, tier.wall + BEAM.flare, base + tier.body - BEAM.height / 2));
    parts.push(box(tier.wall + BEAM.flare * BEAM.baseFlareRatio, BEAM.height, tier.wall + BEAM.flare * BEAM.baseFlareRatio, base + BEAM.height / 2));
  });
  return mergeOrThrow(parts);
}

function buildRoofs(): BufferGeometry {
  return mergeOrThrow(HALL_TIERS.map((tier, index) => roofGeometry(tier.eave).translate(0, TIER_BASES[index] + tier.body, 0)));
}

function buildPillars(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  HALL_TIERS.forEach((tier, index) => {
    const base = TIER_BASES[index] + BEAM.height;
    const height = tier.body - BEAM.height * 2;
    const reach = tier.wall + PILLAR.outset;
    const corner = new CylinderGeometry(PILLAR.corner, PILLAR.corner * 1.05, height, PILLAR.segments, 1, true);
    for (const [sx, sz] of CORNERS) parts.push(corner.clone().translate(sx * reach, base + height / 2, sz * reach));
    corner.dispose();
    const mid = new CylinderGeometry(PILLAR.mid, PILLAR.mid * 1.05, height, PILLAR.segments, 1, true);
    for (const angle of FACE_ANGLES) {
      for (const side of [-1, 1]) parts.push(mid.clone().translate(side * tier.wall * PILLAR.midSpread, base + height / 2, reach - 0.04).rotateY(angle));
    }
    mid.dispose();
  });
  return mergeOrThrow(parts);
}

function hornDirection(sx: number, sz: number): Vector3 {
  return new Vector3(sx * HORN.tilt, 1, sz * HORN.tilt).normalize();
}

function buildHorns(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const up = new Vector3(0, 1, 0);
  HALL_TIERS.forEach((tier, index) => {
    const y = TIER_BASES[index] + tier.body + cornerLift(tier.eave);
    for (const [sx, sz] of CORNERS) {
      const cone = new ConeGeometry(HORN.radius, HORN.length, HORN.segments).translate(0, HORN.length / 2, 0);
      cone.applyQuaternion(new Object3D().quaternion.setFromUnitVectors(up, hornDirection(sx, sz)));
      parts.push(cone.translate(sx * tier.eave, y - HORN.rootSink, sz * tier.eave));
      parts.push(new SphereGeometry(HORN.ballRadius, HORN.ballSegments.width, HORN.ballSegments.height).translate(sx * tier.eave, y - HORN.ballSink, sz * tier.eave));
    }
  });
  const topY = TIER_BASES[HALL_TIERS.length - 1] + HALL_TIERS[HALL_TIERS.length - 1].body + ROOF_RISE * FINIAL.ridgeRatio;
  parts.push(new CylinderGeometry(FINIAL.stemRadius * FINIAL.stemTaper, FINIAL.stemRadius, FINIAL.stemHeight, FINIAL.stemSegments).translate(0, topY + FINIAL.stemHeight / 2, 0));
  return mergeOrThrow(parts.map((part) => (part.index ? part.toNonIndexed() : part)));
}

function named<T extends Mesh>(mesh: T, name: string): T {
  mesh.name = name;
  return mesh;
}

function windows(): InstancedMesh {
  const material = new ShaderMaterial({ vertexShader: WINDOW_VERTEX, fragmentShader: WINDOW_FRAGMENT, uniforms: { uColor: { value: new Color(...WINDOW_GLOW) } } });
  const total = HALL_TIERS.reduce((sum, tier) => sum + tier.windows * FACE_ANGLES.length, 0);
  const mesh = new InstancedMesh(new PlaneGeometry(WINDOW_SIZE.width, WINDOW_SIZE.height), material, total);
  const placer = new Object3D();
  let index = 0;
  HALL_TIERS.forEach((tier, tierIndex) => {
    for (const angle of FACE_ANGLES) {
      for (let slot = 0; slot < tier.windows; slot += 1) {
        const along = (slot - (tier.windows - 1) / 2) * tier.wall * tier.windowSpacing;
        const out = tier.wall + WINDOW_OFFSET;
        placer.rotation.y = angle;
        placer.position.set(Math.sin(angle) * out + Math.cos(angle) * along, TIER_BASES[tierIndex] + tier.body * WINDOW_LEVEL, Math.cos(angle) * out - Math.sin(angle) * along);
        placer.updateMatrix();
        mesh.setMatrixAt(index, placer.matrix);
        index += 1;
      }
    }
  });
  mesh.name = "windows";
  return mesh;
}

function lanterns(): InstancedMesh {
  const total = HALL_TIERS.length * (CORNERS.length + FACE_ANGLES.length * LANTERNS_PER_SIDE);
  const material = new MeshBasicMaterial({ toneMapped: false });
  material.color.setRGB(...LANTERN_GLOW);
  const mesh = new InstancedMesh(new SphereGeometry(LANTERN.radius, LANTERN.segments.width, LANTERN.segments.height), material, total);
  const placer = new Object3D();
  placer.scale.set(1, LANTERN.stretch, 1);
  let index = 0;
  const place = (x: number, y: number, z: number): void => {
    placer.position.set(x, y, z);
    placer.updateMatrix();
    mesh.setMatrixAt(index, placer.matrix);
    index += 1;
  };
  HALL_TIERS.forEach((tier, tierIndex) => {
    const eave = tier.eave * LANTERN.eaveInset;
    const edgeY = TIER_BASES[tierIndex] + tier.body;
    for (const [sx, sz] of CORNERS) place(sx * eave, edgeY + cornerLift(tier.eave) - LANTERN.hang, sz * eave);
    for (const angle of FACE_ANGLES) {
      for (let slot = 0; slot < LANTERNS_PER_SIDE; slot += 1) {
        const along = (slot - (LANTERNS_PER_SIDE - 1) / 2) * eave * LANTERN.spread;
        place(Math.sin(angle) * eave + Math.cos(angle) * along, edgeY - LANTERN.hang * LANTERN.midHangRatio, Math.cos(angle) * eave - Math.sin(angle) * along);
      }
    }
  });
  mesh.name = "lanterns";
  return mesh;
}

function orb(): Mesh {
  const material = new MeshBasicMaterial({ toneMapped: false });
  material.color.setRGB(...ORB_GLOW);
  const last = HALL_TIERS.length - 1;
  const mesh = new Mesh(new SphereGeometry(FINIAL.orbRadius, FINIAL.orbSegments.width, FINIAL.orbSegments.height), material);
  mesh.position.y = TIER_BASES[last] + HALL_TIERS[last].body + ROOF_RISE * FINIAL.ridgeRatio + FINIAL.stemHeight + FINIAL.orbRadius * FINIAL.orbSink;
  mesh.name = "orb";
  return mesh;
}

/**
 * Điện thư các hai tầng mái rộng (gốc ở tâm đáy, y = 0): đế đá có bậc thềm, thân tường tối + cột son, mái cong ngói xanh có diềm vàng,
 * đầu đao vàng, cửa sổ và đèn lồng phát sáng, ngọc đỉnh.
 *
 * @remarks Geometry không phụ thuộc seed nên dựng một lần (`sharedAsset`) và dùng chung giữa các bản dựng; vật liệu chiếu sáng riêng từng bản.
 * Không dùng lại `buildPillars`/`buildRailings`/`buildGoldTrim` của tháp vì các hàm đó cố định chín tầng.
 */
export function createLibraryPavilion(): Group {
  const group = new Group();
  group.name = "library-pavilion";
  group.add(
    named(new Mesh(sharedAsset(SHARED_KEYS.plinth, buildPlinth), new MeshStandardMaterial({ color: STONE_COLOR, roughness: 0.88, metalness: 0.04 })), "plinth"),
    named(new Mesh(sharedAsset(SHARED_KEYS.walls, buildWalls), new MeshStandardMaterial({ color: WALL_COLOR, roughness: 0.78, metalness: 0.02 })), "walls"),
    named(new Mesh(sharedAsset(SHARED_KEYS.roofs, buildRoofs), roofMaterial()), "roofs"),
    named(new Mesh(sharedAsset(SHARED_KEYS.pillars, buildPillars), new MeshStandardMaterial({ color: PILLAR_COLOR, roughness: 0.5, metalness: 0.1 })), "pillars"),
    named(new Mesh(sharedAsset(SHARED_KEYS.horns, buildHorns), new MeshStandardMaterial({ color: GOLD_COLOR, metalness: 0.85, roughness: 0.28, emissive: GOLD_EMISSIVE, emissiveIntensity: 0.6 })), "eave-horns"),
    windows(),
    lanterns(),
    orb(),
  );
  return group;
}
