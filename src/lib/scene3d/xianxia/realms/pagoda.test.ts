import { Box3, Line3, Vector3, type Mesh, type MeshStandardMaterial } from "three";
import { describe, expect, it } from "vitest";
import { bellCenters, HORN_LENGTH, hornBases, hornTips } from "@/lib/scene3d/xianxia/realms/pagoda-details";
import { createPagoda } from "@/lib/scene3d/xianxia/realms/pagoda";
import { isShared } from "@/lib/scene3d/xianxia/realms/shared-assets";

const TIERS = 9;
const MIN_STAIR_STEPS = 6;
const PLINTH_STEPS = 3;

const HORN_PROBE_RADIUS = 0.45;
const BELL_PROBE_RADIUS = 0.32;
const MIN_VERTICES_PER_PART = 8;

const pagoda = createPagoda();

function vertexPositions(target: Mesh): Vector3[] {
  const positions = target.geometry.getAttribute("position");
  return Array.from({ length: positions.count }, (_, index) => new Vector3().fromBufferAttribute(positions, index));
}

function verticesNear(vertices: readonly Vector3[], center: readonly number[], radius: number): number {
  const point = new Vector3(...center);
  return vertices.filter((vertex) => vertex.distanceTo(point) <= radius).length;
}
const mesh = (name: string): Mesh => {
  const found = pagoda.getObjectByName(name) as Mesh | undefined;
  if (!found) throw new Error(`Thiếu ${name}`);
  return found;
};
const standard = (name: string): MeshStandardMaterial => mesh(name).material as MeshStandardMaterial;

describe("tháp chùa chi tiết (8v)", () => {
  it("mái ngói có hoạ tiết ngói (map + bump) và độ bóng khác tường", () => {
    const roof = standard("roofs");
    expect(roof.map).not.toBeNull();
    expect(roof.bumpMap).not.toBeNull();
    expect(roof.roughness).toBeLessThan(standard("walls").roughness);
    expect(mesh("roofs").geometry.getAttribute("uv")).toBeDefined();
  });

  it("cột son đỏ ở mỗi tầng: màu đỏ, đủ cột", () => {
    const pillars = mesh("pillars");
    const color = standard("pillars").color;
    expect(color.r).toBeGreaterThan(color.g * 2);
    expect(pillars.geometry.getAttribute("position").count).toBeGreaterThanOrEqual(TIERS * 8 * 16);
  });

  it("lan can quanh mỗi tầng và nằm trong khối tháp", () => {
    const rail = new Box3().setFromObject(mesh("railings"));
    const whole = new Box3().setFromObject(pagoda);
    expect(rail.min.y).toBeGreaterThan(whole.min.y);
    expect(rail.max.y).toBeLessThan(whole.max.y);
    expect(rail.getSize(new Vector3()).x).toBeLessThanOrEqual(whole.getSize(new Vector3()).x);
  });

  it("đầu đao vàng kim đúng 4 góc × 9 tầng, bóng kim loại, và mesh có đỉnh quanh từng gốc đầu đao", () => {
    expect(standard("eave-horns").metalness).toBeGreaterThanOrEqual(0.7);
    const bases = hornBases();
    expect(bases).toHaveLength(TIERS * 4);
    expect(new Set(bases.map(([x, , z]) => `${Math.sign(x)},${Math.sign(z)}`)).size).toBe(4);
    const vertices = vertexPositions(mesh("eave-horns"));
    for (const base of bases) expect(verticesNear(vertices, base, HORN_PROBE_RADIUS), `đầu đao ${base}`).toBeGreaterThanOrEqual(MIN_VERTICES_PER_PART);
  });

  it("đúng 36 chuông, mỗi chuông có đỉnh mesh vàng bao quanh tâm trong bán kính quả chuông", () => {
    const bells = bellCenters();
    expect(bells).toHaveLength(TIERS * 4);
    const vertices = vertexPositions(mesh("eave-horns"));
    const bases = hornBases();
    bells.forEach((bell, index) => {
      const base = new Vector3(...bases[index]);
      const position = new Vector3(...bell);
      expect(position.distanceTo(base)).toBeLessThan(HORN_LENGTH);
      expect(position.y).toBeGreaterThan(base.y);
      expect(verticesNear(vertices, bell, BELL_PROBE_RADIUS), `chuông ${bell}`).toBeGreaterThanOrEqual(MIN_VERTICES_PER_PART);
    });
  });

  it("đế đá có bậc thềm và đá lát khác vật liệu tường/mái", () => {
    expect(mesh("plinth").geometry.getAttribute("position").count).toBeGreaterThanOrEqual((PLINTH_STEPS + MIN_STAIR_STEPS) * 24);
    const roughness = new Set([standard("plinth").roughness, standard("walls").roughness, standard("roofs").roughness, standard("eave-horns").roughness]);
    expect(roughness.size).toBeGreaterThanOrEqual(4);
  });
});

describe("AC-4 chuông treo dưới đầu đao", () => {
  const BELL_HALF_HEIGHT = 0.24 * 1.25;
  const BELL_HALF_WIDTH = 0.24;
  const HORN_CLEARANCE = 0.3;
  const MAX_SWAY_OFFSET = 0.1;

  it("quả chuông nằm hẳn dưới mũi đầu đao, thẳng dưới mũi, không xuyên trục đao", () => {
    const tips = hornTips();
    const bells = bellCenters();
    expect(tips).toHaveLength(bells.length);
    bells.forEach((bell, index) => {
      const tip = tips[index];
      expect(bell[1] + BELL_HALF_HEIGHT, `chuông ${index} đỉnh chuông`).toBeLessThanOrEqual(tip[1]);
      expect(Math.hypot(bell[0] - tip[0], bell[2] - tip[2]), `chuông ${index} lệch ngang`).toBeLessThanOrEqual(MAX_SWAY_OFFSET);
      const axis = new Line3(new Vector3(...hornBases()[index]), new Vector3(...tip));
      const nearest = axis.closestPointToPoint(new Vector3(...bell), true, new Vector3());
      expect(nearest.distanceTo(new Vector3(...bell)), `chuông ${index} cách thân đao`).toBeGreaterThanOrEqual(Math.max(BELL_HALF_WIDTH, HORN_CLEARANCE));
    });
  });
});

describe("tài sản tháp dùng chung giữa các bản dựng", () => {
  const second = createPagoda();
  const SHARED_PARTS = ["plinth", "walls", "roofs", "pillars", "eave-horns", "railings"] as const;

  it("geometry thân tháp và texture ngói dùng chung (đánh dấu shared), vật liệu riêng từng bản", () => {
    for (const name of SHARED_PARTS) {
      expect(mesh(name).geometry, name).toBe((second.getObjectByName(name) as Mesh).geometry);
      expect(isShared(mesh(name).geometry), name).toBe(true);
      expect(mesh(name).material, name).not.toBe((second.getObjectByName(name) as Mesh).material);
    }
    expect(standard("roofs").map).toBe((second.getObjectByName("roofs") as Mesh & { material: MeshStandardMaterial }).material.map);
    expect(isShared(standard("roofs").map!)).toBe(true);
  });

  it("tháp xa dùng lại đúng geometry của tháp đầy đủ, chỉ bỏ lan can", () => {
    const far = createPagoda({ detail: "far" });
    expect((far.getObjectByName("walls") as Mesh).geometry).toBe(mesh("walls").geometry);
    expect(far.getObjectByName("railings")).toBeUndefined();
  });
});
