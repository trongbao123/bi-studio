import { BoxGeometry, BufferGeometry, Color, DoubleSide, Group, InstancedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, ShaderMaterial, SphereGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  BEAM_FLARE,
  BEAM_HEIGHT,
  BODY_HEIGHT,
  cornerLift,
  eaveHalfWidth,
  FACE_ANGLES,
  PAGODA_TIERS,
  ROOF_RISE,
  tierBaseY,
  wallHalfWidth,
} from "@/lib/scene3d/xianxia/realms/pagoda-layout";
import { buildGoldTrim, buildPillars, buildPlinth, buildRailings, createTileTexture, FINIAL } from "@/lib/scene3d/xianxia/realms/pagoda-details";
import { sharedAsset } from "@/lib/scene3d/xianxia/realms/shared-assets";
import { roofGeometry } from "@/lib/scene3d/xianxia/realms/pagoda-roof";
import { WINDOW_FRAGMENT, WINDOW_VERTEX } from "@/lib/scene3d/xianxia/shaders/pagoda.glsl";

const WINDOWS_PER_FACE = 3;
const WINDOW_SIZE = { width: 0.95, height: 1.6 };
const WINDOW_SPREAD = 0.56;
const WINDOW_OFFSET = 0.03;
const LANTERN_RADIUS = 0.42;
const LANTERN_STRETCH = 1.3;
const LANTERN_HANG = 0.85;
const LANTERN_SEGMENTS = { width: 8, height: 6 };
const BRACKET = { perFace: 6, width: 0.5, height: 0.5, depth: 0.9 } as const;
const WALL_COLOR = "#2c0907";
const PILLAR_COLOR = "#b3241a";
const RAILING_COLOR = "#8a1c14";
const STONE_COLOR = "#3a4262";
const ROOF_EMISSIVE = new Color("#0f4f88");
const GOLD_COLOR = "#ffc23c";
const GOLD_EMISSIVE = "#8a5a10";
/** HDR (trên ngưỡng bloom) để cửa sổ và đèn lồng toả quầng. */
const WINDOW_GLOW = [2.0, 1.05, 0.35] as const;
const LANTERN_GLOW = [2.6, 1.0, 0.22] as const;
const ORB_GLOW = [3.0, 2.2, 0.8] as const;

/** Mức chi tiết: `far` bỏ lan can (không thấy từ xa) để bớt lệnh vẽ cho tháp nhỏ trên đảo xa. */
export type PagodaDetail = "full" | "far";

function mergeOrThrow(parts: BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  if (!merged) throw new Error("Không gộp được hình học tháp");
  return merged;
}

function box(halfX: number, height: number, halfZ: number, centerY: number): BoxGeometry {
  return new BoxGeometry(halfX * 2, height, halfZ * 2).translate(0, centerY, 0);
}

/** Hàng đấu củng dưới hiên: khối nhỏ nhô ra đỡ mái, bốn mặt mỗi tầng, tạo nhịp bóng ở chân mái. */
function bracketRow(tier: number): BufferGeometry[] {
  const wall = wallHalfWidth(tier);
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
    const wall = wallHalfWidth(tier);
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
    const wall = wallHalfWidth(tier);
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

function buildOrb(): Mesh {
  const material = new MeshBasicMaterial({ toneMapped: false });
  material.color.setRGB(...ORB_GLOW);
  const orb = new Mesh(new SphereGeometry(FINIAL.orbRadius, 16, 12), material);
  orb.position.y = tierBaseY(PAGODA_TIERS - 1) + BODY_HEIGHT + ROOF_RISE * 0.9 + FINIAL.stemHeight + FINIAL.orbRadius * 0.6;
  orb.name = "orb";
  return orb;
}

function named<T extends Mesh>(mesh: T, name: string): T {
  mesh.name = name;
  return mesh;
}

const SHARED_PART_KEYS = { plinth: "pagoda:plinth", walls: "pagoda:walls", roofs: "pagoda:roofs", pillars: "pagoda:pillars", horns: "pagoda:eave-horns", railings: "pagoda:railings", tiles: "pagoda:tiles" } as const;

/** Vật liệu mái ngói xanh vảy cá (texture ngói dùng chung); mỗi bản dựng một vật liệu riêng vì có chiếu sáng. */
export function roofMaterial(): MeshStandardMaterial {
  const tiles = sharedAsset(SHARED_PART_KEYS.tiles, createTileTexture);
  return new MeshStandardMaterial({ vertexColors: true, map: tiles, bumpMap: tiles, bumpScale: 2.2, roughness: 0.3, metalness: 0.3, side: DoubleSide, emissive: ROOF_EMISSIVE, emissiveIntensity: 0.3 });
}

/**
 * Tháp chùa 9 tầng dựng thủ tục (gốc ở tâm đáy, y = 0): đế đá có bậc, thân tối + cột son đỏ + dầm, mái cong ngói vảy cá xanh có bờ nóc và
 * đầu đao vàng, lan can, chuông gió treo đầu đao, cửa sổ và đèn lồng phát sáng, đỉnh vàng.
 *
 * @param opts.detail `full` mặc định; `far` bỏ lan can cho tháp nhỏ ở xa.
 * @remarks Ít lệnh vẽ: các phần cùng vật liệu được gộp, cửa sổ và đèn lồng là `InstancedMesh`. Geometry thân tháp và texture ngói dựng một lần
 * (`sharedAsset`, tất định, không phụ thuộc seed) và dùng chung giữa mọi bản dựng; vật liệu có chiếu sáng luôn riêng từng bản.
 * Các mesh dùng chung geometry/material với bản lật mặt hồ nên người gọi dispose theo tập duy nhất.
 */
export function createPagoda(opts: { detail?: PagodaDetail } = {}): Group {
  const group = new Group();
  group.name = "pagoda";
  const full = (opts.detail ?? "full") === "full";
  group.add(
    named(new Mesh(sharedAsset(SHARED_PART_KEYS.plinth, buildPlinth), new MeshStandardMaterial({ color: STONE_COLOR, roughness: 0.88, metalness: 0.04 })), "plinth"),
    named(new Mesh(sharedAsset(SHARED_PART_KEYS.walls, buildTierBodies), new MeshStandardMaterial({ color: WALL_COLOR, roughness: 0.78, metalness: 0.02 })), "walls"),
    named(new Mesh(sharedAsset(SHARED_PART_KEYS.roofs, buildRoofs), roofMaterial()), "roofs"),
    named(new Mesh(sharedAsset(SHARED_PART_KEYS.pillars, buildPillars), new MeshStandardMaterial({ color: PILLAR_COLOR, roughness: 0.5, metalness: 0.1 })), "pillars"),
    named(new Mesh(sharedAsset(SHARED_PART_KEYS.horns, buildGoldTrim), new MeshStandardMaterial({ color: GOLD_COLOR, metalness: 0.85, roughness: 0.28, emissive: GOLD_EMISSIVE, emissiveIntensity: 0.6 })), "eave-horns"),
    buildWindows(),
    buildLanterns(),
    buildOrb(),
  );
  if (full) group.add(named(new Mesh(sharedAsset(SHARED_PART_KEYS.railings, buildRailings), new MeshStandardMaterial({ color: RAILING_COLOR, roughness: 0.55, metalness: 0.08 })), "railings"));
  return group;
}
