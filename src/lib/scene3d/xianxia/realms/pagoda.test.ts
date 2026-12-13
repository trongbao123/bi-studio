import { Box3, Vector3, type Mesh, type MeshStandardMaterial } from "three";
import { describe, expect, it } from "vitest";
import { bellCenters, HORN_LENGTH, hornBases } from "@/lib/scene3d/xianxia/realms/pagoda-details";
import { createPagoda } from "@/lib/scene3d/xianxia/realms/pagoda";

const TIERS = 9;
const MIN_STAIR_STEPS = 6;
const PLINTH_STEPS = 3;

const pagoda = createPagoda();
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

  it("đầu đao vàng kim đúng 4 góc × 9 tầng, bóng kim loại, nằm ở góc hiên", () => {
    expect(standard("eave-horns").metalness).toBeGreaterThanOrEqual(0.7);
    const bases = hornBases();
    expect(bases).toHaveLength(TIERS * 4);
    const corners = new Set(bases.map(([x, , z]) => `${Math.sign(x)},${Math.sign(z)}`));
    expect(corners.size).toBe(4);
    const box = new Box3().setFromObject(mesh("eave-horns"));
    for (const [x, y, z] of bases) expect(box.containsPoint(new Vector3(x, y, z))).toBe(true);
  });

  it("đúng 36 chuông, mỗi chuông treo sát đầu đao của nó và nằm trong mesh vàng", () => {
    const bells = bellCenters();
    const bases = hornBases();
    expect(bells).toHaveLength(TIERS * 4);
    const box = new Box3().setFromObject(mesh("eave-horns"));
    bells.forEach((bell, index) => {
      const base = new Vector3(...bases[index]);
      const position = new Vector3(...bell);
      expect(position.distanceTo(base)).toBeLessThan(HORN_LENGTH);
      expect(position.y).toBeGreaterThan(base.y);
      expect(Math.sign(position.x)).toBe(Math.sign(base.x));
      expect(Math.sign(position.z)).toBe(Math.sign(base.z));
      expect(box.containsPoint(position)).toBe(true);
    });
  });

  it("đế đá có bậc thềm và đá lát khác vật liệu tường/mái", () => {
    expect(mesh("plinth").geometry.getAttribute("position").count).toBeGreaterThanOrEqual((PLINTH_STEPS + MIN_STAIR_STEPS) * 24);
    const roughness = new Set([standard("plinth").roughness, standard("walls").roughness, standard("roofs").roughness, standard("eave-horns").roughness]);
    expect(roughness.size).toBeGreaterThanOrEqual(4);
  });
});
