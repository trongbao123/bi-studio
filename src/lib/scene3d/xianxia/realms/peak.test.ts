import { Box3, Vector3, type BufferGeometry, type Group, type Mesh } from "three";
import { describe, expect, it } from "vitest";
import { createPeak, peakHeight, type PeakSpec } from "@/lib/scene3d/xianxia/realms/peak";
import { isShared } from "@/lib/scene3d/xianxia/realms/shared-assets";

const SPEC: PeakSpec = { seed: 7, height: 90, radius: 44, ridges: 5 };
const GRID_STEP = 1;
const SUMMIT_TOLERANCE = 2;
const MIN_SUMMITS = 3;
const SUMMIT_FLOOR_RATIO = 0.2;
const MAX_DRAW_CALLS = 10;
const MIN_LUMINANCE = 0.03;
const OUTSIDE_RADIUS_RATIO = 1.5;
const SUMMIT_HEIGHT_TOLERANCE = 1;
const FOOTPRINT_RATIO = 1.3;

function peakOf(spec = SPEC): Group {
  return createPeak(spec);
}

function rockOf(group: Group): Mesh {
  return group.getObjectByName("peak-rock") as Mesh;
}

function gridPoints(): Array<{ x: number; z: number; height: number }> {
  const points: Array<{ x: number; z: number; height: number }> = [];
  for (let x = -SPEC.radius; x <= SPEC.radius; x += GRID_STEP) {
    for (let z = -SPEC.radius; z <= SPEC.radius; z += GRID_STEP) points.push({ x, z, height: peakHeight(SPEC, x, z) });
  }
  return points;
}

describe("peakHeight", () => {
  it("tất định và không âm", () => {
    for (const { x, z, height } of gridPoints()) {
      expect(height).toBeGreaterThanOrEqual(0);
      expect(peakHeight(SPEC, x, z)).toBe(height);
    }
  });

  it("cao nhất ở tâm ±2 và bằng spec.height ±5%", () => {
    const highest = gridPoints().reduce((best, point) => (point.height > best.height ? point : best));
    expect(Math.hypot(highest.x, highest.z)).toBeLessThanOrEqual(SUMMIT_TOLERANCE);
    expect(Math.abs(highest.height - SPEC.height)).toBeLessThanOrEqual(SPEC.height * 0.05);
  });

  it("ngoài bán kính chân núi thì phẳng về 0", () => {
    expect(peakHeight(SPEC, SPEC.radius * OUTSIDE_RADIUS_RATIO, 0)).toBe(0);
    expect(peakHeight(SPEC, 0, -SPEC.radius * OUTSIDE_RADIUS_RATIO)).toBe(0);
  });

  it("có đỉnh chính và ≥ 2 đỉnh phụ (cực đại cục bộ cao hơn 20% chiều cao)", () => {
    const heightAt = (x: number, z: number): number => peakHeight(SPEC, x, z);
    const summits = gridPoints().filter(({ x, z, height }) => {
      if (height < SPEC.height * SUMMIT_FLOOR_RATIO) return false;
      for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2], [2, 2], [-2, -2], [2, -2], [-2, 2]]) if (heightAt(x + dx, z + dz) > height) return false;
      return true;
    });
    expect(summits.length).toBeGreaterThanOrEqual(MIN_SUMMITS);
  });

  it("seed khác cho địa hình khác", () => {
    const other = { ...SPEC, seed: SPEC.seed + 1 };
    const differs = gridPoints().some(({ x, z, height }) => peakHeight(other, x, z) !== height);
    expect(differs).toBe(true);
  });
});

describe("createPeak", () => {
  it("nhóm tên peak, ≤ 10 lệnh vẽ (thân đá + 8 phần đình + dự phòng), có thân đá peak-rock và đình trên đỉnh peak-shrine", () => {
    const group = peakOf();
    expect(group.name).toBe("peak");
    expect(rockOf(group).isMesh).toBe(true);
    let calls = 0;
    group.traverse((node) => {
      if ((node as Mesh).isMesh) calls += 1;
    });
    expect(calls).toBeLessThanOrEqual(MAX_DRAW_CALLS);
    const shrine = group.getObjectByName("peak-shrine");
    expect(shrine).toBeDefined();
    expect(Math.abs(shrine!.position.y - peakHeight(SPEC, 0, 0))).toBeLessThanOrEqual(SUMMIT_HEIGHT_TOLERANCE + 1);
  });

  it("đỉnh thân đá cao đúng peakHeight tại tâm, chân núi không vượt 1,3 bán kính", () => {
    const geometry = rockOf(peakOf()).geometry as BufferGeometry;
    geometry.computeBoundingBox();
    const box = geometry.boundingBox as Box3;
    expect(Math.abs(box.max.y - peakHeight(SPEC, 0, 0))).toBeLessThanOrEqual(SUMMIT_HEIGHT_TOLERANCE);
    expect(Math.max(box.max.x, box.max.z, -box.min.x, -box.min.z)).toBeLessThanOrEqual(SPEC.radius * FOOTPRINT_RATIO);
  });

  it("thân đá có màu đỉnh, không đen bệt (độ sáng mọi đỉnh ≥ 0,03) và chân núi chìm dưới 0", () => {
    const geometry = rockOf(peakOf()).geometry as BufferGeometry;
    const colors = geometry.getAttribute("color");
    const positions = geometry.getAttribute("position");
    expect(colors.count).toBe(positions.count);
    for (let index = 0; index < colors.count; index += 1) {
      expect(0.2126 * colors.getX(index) + 0.7152 * colors.getY(index) + 0.0722 * colors.getZ(index)).toBeGreaterThanOrEqual(MIN_LUMINANCE);
    }
    geometry.computeBoundingBox();
    expect((geometry.boundingBox as Box3).min.y).toBeLessThan(0);
  });

  it("geometry thân đá dùng chung theo spec giữa các lần dựng", () => {
    const first = rockOf(peakOf()).geometry;
    expect(rockOf(peakOf()).geometry).toBe(first);
    expect(isShared(first)).toBe(true);
    expect(rockOf(peakOf({ ...SPEC, seed: SPEC.seed + 1 })).geometry).not.toBe(first);
  });

  it("pháp tuyến hướng lên ở mặt trên đỉnh (đủ để hứng nắng)", () => {
    const geometry = rockOf(peakOf()).geometry as BufferGeometry;
    const normals = geometry.getAttribute("normal");
    const positions = geometry.getAttribute("position");
    const apex = new Vector3();
    let best = -Infinity;
    for (let index = 0; index < positions.count; index += 1) {
      if (positions.getY(index) > best) {
        best = positions.getY(index);
        apex.set(normals.getX(index), normals.getY(index), normals.getZ(index));
      }
    }
    expect(apex.y).toBeGreaterThan(0.3);
  });
});
