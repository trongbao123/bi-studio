import { BoxGeometry, BufferGeometry, ConeGeometry, CylinderGeometry, DataTexture, Quaternion, RepeatWrapping, SphereGeometry, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  BEAM_FLARE,
  BEAM_HEIGHT,
  BODY_HEIGHT,
  cornerLift,
  eaveHalfWidth,
  FACE_ANGLES,
  PAGODA_TIERS,
  PLINTH_HEIGHT,
  PLINTH_STEPS,
  ROOF_RISE,
  tierBaseY,
  wallHalfWidth,
} from "@/lib/scene3d/xianxia/realms/pagoda-layout";

export const TILE_SIZE = 1.1;
const TILE_TEXTURE_SIZE = 64;
const PILLAR = { corner: 0.3, mid: 0.2, segments: 8, outset: 0.14, midSpread: 0.28 };
const RAILING = { distance: 0.95, height: 0.95, postSpacing: 2.0, postWidth: 0.16, railThickness: 0.14 };
export const HORN_LENGTH = 1.9;
const HORN = { length: HORN_LENGTH, radius: 0.3, segments: 6, tilt: 0.55, ballRadius: 0.34 };
const BELL = { radius: 0.24, stretch: 1.25, hang: 0.3, stringRadius: 0.025, stringSegments: 3, segments: 6 };
const HORN_ROOT_SINK = 0.1;
const STAIR = { steps: 6, width: 4.6, run: 0.95 };
export const FINIAL = { stemHeight: 5.2, stemRadius: 0.3, ringCount: 5, ringRadius: 1.0, orbRadius: 0.75 };

function box(halfX: number, height: number, halfZ: number, centerY: number): BoxGeometry {
  return new BoxGeometry(halfX * 2, height, halfZ * 2).translate(0, centerY, 0);
}

function mergeOrThrow(parts: BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  if (!merged) throw new Error("Không gộp được hình học tháp");
  return merged;
}

/** Hoạ tiết ngói vảy cá: hàng cung tròn so le, rãnh tối giữa các viên, dùng cho cả màu lẫn bump. */
export function createTileTexture(): DataTexture {
  const size = TILE_TEXTURE_SIZE;
  const texels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const row = Math.floor((y / size) * 4);
      const shift = row % 2 === 0 ? 0 : size / 8;
      const localX = (((x + shift) % (size / 4)) / (size / 4)) * 2 - 1;
      const localY = (((y % (size / 4)) / (size / 4)) * 2 - 1);
      const arc = Math.min(1, Math.hypot(localX, localY * 0.9 - 0.15));
      const lit = 0.5 + 0.5 * (1 - arc * arc);
      const groove = arc > 0.86 ? 0.55 : 1;
      const shade = Math.round(255 * Math.min(1, lit * groove));
      texels.set([shade, shade, shade, 255], (y * size + x) * 4);
    }
  }
  const texture = new DataTexture(texels, size, size);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

/** Cột son đỏ: bốn cột góc và hai cột giữa mỗi mặt, chạy suốt thân từng tầng. */
export function buildPillars(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (let tier = 0; tier < PAGODA_TIERS; tier++) {
    const wall = wallHalfWidth(tier);
    const base = tierBaseY(tier) + BEAM_HEIGHT;
    const height = BODY_HEIGHT - BEAM_HEIGHT * 2;
    const reach = wall + PILLAR.outset;
    const corner = new CylinderGeometry(PILLAR.corner, PILLAR.corner * 1.05, height, PILLAR.segments, 1, true);
    for (const [x, z] of [[reach, reach], [-reach, reach], [reach, -reach], [-reach, -reach]]) parts.push(corner.clone().translate(x, base + height / 2, z));
    corner.dispose();
    const mid = new CylinderGeometry(PILLAR.mid, PILLAR.mid * 1.05, height, PILLAR.segments, 1, true);
    for (const angle of FACE_ANGLES) {
      for (const side of [-1, 1]) {
        parts.push(mid.clone().translate(side * wall * PILLAR.midSpread * 2, base + height / 2, reach - 0.04).rotateY(angle));
      }
    }
    mid.dispose();
  }
  return mergeOrThrow(parts);
}

function railingSide(half: number, y: number, parts: BufferGeometry[]): void {
  const length = half * 2;
  const posts = Math.max(2, Math.round(length / RAILING.postSpacing));
  for (const height of [RAILING.height - RAILING.railThickness / 2, RAILING.height * 0.45]) {
    parts.push(new BoxGeometry(length, RAILING.railThickness, RAILING.railThickness).translate(0, y + height, half));
  }
  for (let post = 0; post <= posts; post++) {
    const x = (post / posts - 0.5) * length;
    parts.push(new BoxGeometry(RAILING.postWidth, RAILING.height, RAILING.postWidth).translate(x, y + RAILING.height / 2, half));
  }
}

/** Lan can quanh sàn mỗi tầng: tay vịn trên, thanh giữa và cột con, bốn mặt. */
export function buildRailings(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (let tier = 0; tier < PAGODA_TIERS; tier++) {
    const half = wallHalfWidth(tier) + BEAM_FLARE + RAILING.distance;
    for (const angle of FACE_ANGLES) {
      const side: BufferGeometry[] = [];
      railingSide(half, tierBaseY(tier), side);
      parts.push(...side.map((part) => part.rotateY(angle)));
    }
  }
  return mergeOrThrow(parts);
}

const CORNERS = [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const;

/** Gốc của đầu đao ở góc mái (sx, sz ∈ ±1) tầng `tier`. */
function hornBase(tier: number, sx: number, sz: number): Vector3 {
  const half = eaveHalfWidth(tier);
  return new Vector3(sx * half, tierBaseY(tier) + BODY_HEIGHT + cornerLift(half), sz * half);
}

const hornDirection = (sx: number, sz: number): Vector3 => new Vector3(sx * HORN.tilt, 1, sz * HORN.tilt).normalize();

function hornTip(tier: number, sx: number, sz: number): Vector3 {
  const reach = hornDirection(sx, sz).multiplyScalar(HORN.length);
  return hornBase(tier, sx, sz).add(reach).setY(hornBase(tier, sx, sz).y - HORN_ROOT_SINK + reach.y);
}

/** Chuông treo thẳng dưới mũi đầu đao bằng sợi dây ngắn, không cắt qua trục đao. */
function bellAt(tier: number, sx: number, sz: number): Vector3 {
  const tip = hornTip(tier, sx, sz);
  return tip.setY(tip.y - BELL.hang - BELL.radius * BELL.stretch);
}

/** Gốc mọi đầu đao: 4 góc × `PAGODA_TIERS`, theo thứ tự tầng rồi góc. */
export function hornBases(): [number, number, number][] {
  return Array.from({ length: PAGODA_TIERS }, (_, tier) => CORNERS.map(([sx, sz]) => hornBase(tier, sx, sz).toArray() as [number, number, number])).flat();
}

/** Mũi mọi đầu đao (cùng thứ tự `hornBases`). */
export function hornTips(): [number, number, number][] {
  return Array.from({ length: PAGODA_TIERS }, (_, tier) => CORNERS.map(([sx, sz]) => hornTip(tier, sx, sz).toArray() as [number, number, number])).flat();
}

/** Tâm mọi chuông gió (cùng thứ tự `hornBases`): mỗi đầu đao một chuông treo ở mũi. */
export function bellCenters(): [number, number, number][] {
  return Array.from({ length: PAGODA_TIERS }, (_, tier) => CORNERS.map(([sx, sz]) => bellAt(tier, sx, sz).toArray() as [number, number, number])).flat();
}

/** Đầu đao vàng kim cong vểnh ra ngoài ở bốn góc mỗi tầng, chuông gió, kèm đỉnh vàng (cột + vòng) trên cùng. */
export function buildGoldTrim(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const up = new Vector3(0, 1, 0);
  const turn = new Quaternion();
  for (let tier = 0; tier < PAGODA_TIERS; tier++) {
    for (const [sx, sz] of CORNERS) {
      const base = hornBase(tier, sx, sz);
      turn.setFromUnitVectors(up, hornDirection(sx, sz));
      parts.push(new ConeGeometry(HORN.radius, HORN.length, HORN.segments).translate(0, HORN.length / 2, 0).applyQuaternion(turn).translate(base.x, base.y - HORN_ROOT_SINK, base.z));
      parts.push(new SphereGeometry(HORN.ballRadius, 6, 4).translate(base.x, base.y - 0.05, base.z));
      const bell = bellAt(tier, sx, sz);
      parts.push(new SphereGeometry(BELL.radius, BELL.segments, 4).scale(1, BELL.stretch, 1).translate(bell.x, bell.y, bell.z));
      const tip = hornTip(tier, sx, sz);
      parts.push(new CylinderGeometry(BELL.stringRadius, BELL.stringRadius, BELL.hang + BELL.radius, BELL.stringSegments).translate(tip.x, tip.y - (BELL.hang + BELL.radius) / 2, tip.z));
    }
  }
  const topY = tierBaseY(PAGODA_TIERS - 1) + BODY_HEIGHT + ROOF_RISE * 0.9;
  parts.push(new CylinderGeometry(FINIAL.stemRadius * 0.6, FINIAL.stemRadius, FINIAL.stemHeight, 10).translate(0, topY + FINIAL.stemHeight / 2, 0));
  for (let ring = 0; ring < FINIAL.ringCount; ring++) {
    const scale = 1 - ring * 0.17;
    parts.push(new CylinderGeometry(FINIAL.ringRadius * scale, FINIAL.ringRadius * 0.8 * scale, 0.22, 16).translate(0, topY + 0.7 + ring * 0.8, 0));
  }
  const flat = parts.map((part) => (part.index ? part.toNonIndexed() : part));
  parts.forEach((part, index) => {
    if (flat[index] !== part) part.dispose();
  });
  return mergeOrThrow(flat);
}

/** Bậc thềm đá mặt trước tháp (hướng +z): các khối thấp dần ra phía ngoài đế. */
function buildStairs(): BufferGeometry {
  const frontEdge = PLINTH_STEPS[0].half;
  const parts = Array.from({ length: STAIR.steps }, (_, step) => {
    const top = PLINTH_HEIGHT * (1 - (step + 1) / (STAIR.steps + 1));
    return new BoxGeometry(STAIR.width, top, STAIR.run).translate(0, top / 2, frontEdge + STAIR.run / 2 + step * STAIR.run);
  });
  return mergeOrThrow(parts);
}

/** Đế đá ba bậc thu dần kèm bậc thềm mặt trước. */
export function buildPlinth(): BufferGeometry {
  let elevation = 0;
  const parts = PLINTH_STEPS.map((step) => {
    const part = box(step.half, step.height, step.half, elevation + step.height / 2);
    elevation += step.height;
    return part;
  });
  return mergeOrThrow([...parts, buildStairs()]);
}
