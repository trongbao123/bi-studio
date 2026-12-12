import { BufferAttribute, BufferGeometry, CatmullRomCurve3, LatheGeometry, Vector2, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Vec3 } from "@/lib/scene3d/xianxia/flight-path";

export type TubeSpec = {
  /** Đường tâm của ống, ≥ 2 điểm. */
  points: readonly Vec3[];
  /** Bán kính rải đều theo chiều dài; đầu và cuối đúng bằng phần tử đầu/cuối. */
  radii: readonly number[];
  sides: number;
  /** Tỉ lệ trục phụ so với trục chính của tiết diện (< 1: dẹt); mặc định 1. */
  flatten?: number;
};

function radiusAlong(radii: readonly number[], progress: number): number {
  const scaled = progress * (radii.length - 1);
  const lower = Math.min(radii.length - 2, Math.floor(scaled));
  return radii[lower] + (radii[lower + 1] - radii[lower]) * (scaled - lower);
}

const tangent = new Vector3();
const normal = new Vector3();
const binormal = new Vector3();
const lastTangent = new Vector3(0, 0, 1);
const cursor = new Vector3();
const lead = new Vector3();

function tangentAt(points: readonly Vec3[], ring: number): Vector3 {
  const behind = points[Math.max(0, ring - 1)];
  const ahead = points[Math.min(points.length - 1, ring + 1)];
  tangent.set(ahead[0] - behind[0], ahead[1] - behind[1], ahead[2] - behind[2]);
  if (tangent.lengthSq() > 1e-12) tangent.normalize();
  else tangent.copy(lastTangent);
  lastTangent.copy(tangent);
  return tangent;
}

function seedNormal(forward: Vector3): void {
  normal.set(Math.abs(forward.y) < 0.9 ? 0 : 1, Math.abs(forward.y) < 0.9 ? 1 : 0, 0);
  normal.addScaledVector(forward, -normal.dot(forward)).normalize();
}

/** Ống có bán kính đổi dần dọc đường tâm: đỉnh xếp theo vòng, mỗi vòng `sides + 1` đỉnh (đỉnh đầu và cuối vòng trùng vị trí). */
export function taperedTubeGeometry(spec: TubeSpec): BufferGeometry {
  const { points, radii, sides } = spec;
  if (points.length < 2) throw new Error("taperedTubeGeometry: points cần ≥ 2 điểm");
  if (radii.length < 2) throw new Error("taperedTubeGeometry: radii cần ≥ 2 phần tử");
  const flatten = spec.flatten ?? 1;
  const rings = points.length;
  const ringSize = sides + 1;
  const positions = new Float32Array(rings * ringSize * 3);
  const normals = new Float32Array(rings * ringSize * 3);
  const uvs = new Float32Array(rings * ringSize * 2);
  lastTangent.set(0, 0, 1);
  for (let ring = 0; ring < rings; ring++) {
    const forward = tangentAt(points, ring);
    if (ring === 0) seedNormal(forward);
    else normal.addScaledVector(forward, -normal.dot(forward)).normalize();
    binormal.crossVectors(forward, normal);
    const radius = radiusAlong(radii, ring / (rings - 1));
    for (let side = 0; side < ringSize; side++) {
      const angle = (2 * Math.PI * side) / sides;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const slot = ring * ringSize + side;
      cursor.copy(normal).multiplyScalar(cos * radius).addScaledVector(binormal, sin * radius * flatten);
      positions.set([points[ring][0] + cursor.x, points[ring][1] + cursor.y, points[ring][2] + cursor.z], slot * 3);
      lead.copy(normal).multiplyScalar(cos * flatten).addScaledVector(binormal, sin).normalize();
      normals.set([lead.x, lead.y, lead.z], slot * 3);
      uvs.set([side / sides, ring / (rings - 1)], slot * 2);
    }
  }
  const indices: number[] = [];
  for (let ring = 0; ring < rings - 1; ring++) {
    for (let side = 0; side < sides; side++) {
      const near = ring * ringSize + side;
      const far = near + ringSize;
      indices.push(near, near + 1, far, near + 1, far + 1, far);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

/** Gộp nhiều ống thành một geometry (sừng + nhánh sừng). */
export function mergeTubes(parts: readonly BufferGeometry[]): BufferGeometry {
  if (parts.length === 0) throw new Error("mergeTubes: danh sách ống rỗng");
  const merged = mergeGeometries(parts as BufferGeometry[]);
  if (!merged) throw new Error("mergeTubes: không ghép được (rỗng hoặc thuộc tính lệch nhau)");
  parts.forEach((part) => part.dispose());
  return merged;
}

const FAN_ROWS = 8;
const FAN_COLUMNS_PER_RIB = 4;
const FAN_VALLEY_DEPTH = 0.3;
const FAN_RIB_MIN_REACH = 0.78;

export type FanSpec = { ribs: number; spread: number };

function columnReach(phase: number, ribs: number): number {
  const envelope = FAN_RIB_MIN_REACH + (1 - FAN_RIB_MIN_REACH) * Math.sin((Math.PI * phase) / Math.max(1, ribs - 1));
  return envelope * (1 - FAN_VALLEY_DEPTH * (1 - Math.sqrt(Math.abs(Math.cos(Math.PI * phase)))));
}

/**
 * Quạt có gân nằm trên mặt phẳng x–y, đỉnh quạt ở gốc toạ độ, bán kính tối đa 1, gân toả quanh trục +x.
 * `uv.x` chạy 0..ribs-1 (số nguyên đúng tại gân), `uv.y` = 0 ở gốc quạt, 1 ở mép; mép ngoài lõm giữa hai gân.
 */
export function makeFanGeometry(spec: FanSpec): BufferGeometry {
  if (spec.ribs < 2) throw new Error("makeFanGeometry: ribs cần ≥ 2");
  const columns = FAN_COLUMNS_PER_RIB * (spec.ribs - 1) + 1;
  const stride = FAN_ROWS + 1;
  const positions = new Float32Array(columns * stride * 3);
  const uvs = new Float32Array(columns * stride * 2);
  for (let column = 0; column < columns; column++) {
    const angle = -spec.spread / 2 + (spec.spread * column) / (columns - 1);
    const reach = columnReach(column / FAN_COLUMNS_PER_RIB, spec.ribs);
    for (let row = 0; row <= FAN_ROWS; row++) {
      const along = row / FAN_ROWS;
      const slot = column * stride + row;
      positions.set([Math.cos(angle) * along * reach, Math.sin(angle) * along * reach, 0], slot * 3);
      uvs.set([column / FAN_COLUMNS_PER_RIB, along], slot * 2);
    }
  }
  const indices: number[] = [];
  for (let column = 0; column < columns - 1; column++) {
    for (let row = 0; row < FAN_ROWS; row++) {
      const near = column * stride + row;
      const far = near + stride;
      indices.push(near, far, near + 1, near + 1, far, far + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

const BARREL_ROWS = 28;
const BARREL_SIDES = 32;
const BARREL_SQUARENESS = 14;

/** Làm mượt đường gấp khúc bằng Catmull-Rom, lấy `samples` điểm cách đều tham số. */
export function smoothPath(points: readonly Vec3[], samples: number): Vec3[] {
  const curve = new CatmullRomCurve3(points.map(([x, y, z]) => new Vector3(x, y, z)), false, "centripetal");
  return curve.getPoints(samples - 1).map((point) => [point.x, point.y, point.z] as Vec3);
}

/** Đốt thân dạng thùng dài −1..1 theo trục z: trụ gần như thẳng, khép tròn ở hai đầu; ghép liền nhau không gối lên nhau nên không z-fight. */
export function makeBarrelGeometry(): BufferGeometry {
  const profile: Vector2[] = [];
  for (let row = 0; row <= BARREL_ROWS; row++) {
    const unit = -1 + (2 * row) / BARREL_ROWS;
    const along = Math.sign(unit) * Math.sqrt(Math.abs(unit));
    profile.push(new Vector2(Math.pow(Math.max(0, 1 - Math.pow(Math.abs(along), BARREL_SQUARENESS)), 1 / BARREL_SQUARENESS), along));
  }
  const geometry = new LatheGeometry(profile, BARREL_SIDES);
  geometry.rotateX(Math.PI / 2);
  return geometry;
}
