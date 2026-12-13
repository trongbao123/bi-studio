import { Box3, Vector3, type InstancedMesh, type Mesh, type MeshStandardMaterial } from "three";
import { describe, expect, it } from "vitest";
import { createPagoda } from "@/lib/scene3d/xianxia/realms/pagoda";

const TIERS = 9;
const MIN_STAIR_STEPS = 6;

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

  it("đầu đao vàng kim ở bốn góc hiên mỗi tầng, bóng kim loại", () => {
    const horns = mesh("eave-horns");
    expect(standard("eave-horns").metalness).toBeGreaterThanOrEqual(0.7);
    expect(horns.geometry.getAttribute("position").count).toBeGreaterThanOrEqual(TIERS * 4 * 6);
  });

  it("chuông treo đầu đao là một InstancedMesh, mỗi góc mỗi tầng một chuông", () => {
    const bells = pagoda.getObjectByName("bells") as InstancedMesh;
    expect(bells.isInstancedMesh).toBe(true);
    expect(bells.count).toBe(TIERS * 4);
  });

  it("đế đá có bậc thềm và đá lát khác vật liệu tường/mái", () => {
    const stairs = mesh("stairs");
    expect(stairs.geometry.getAttribute("position").count).toBeGreaterThanOrEqual(MIN_STAIR_STEPS * 24);
    const roughness = new Set([standard("plinth").roughness, standard("walls").roughness, standard("roofs").roughness, standard("eave-horns").roughness]);
    expect(roughness.size).toBeGreaterThanOrEqual(4);
  });
});
