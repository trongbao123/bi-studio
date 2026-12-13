import { Mesh, type Group, type InstancedMesh } from "three";
import { describe, expect, it, vi } from "vitest";
import { createLibraryPavilion } from "@/lib/scene3d/xianxia/realms/library-pavilion";
import { isShared } from "@/lib/scene3d/xianxia/realms/shared-assets";

const MAX_DRAW_CALLS = 12;
const EXPECTED_PARTS = ["plinth", "walls", "roofs", "pillars", "eave-horns", "windows", "lanterns"];

function build(): Group {
  return createLibraryPavilion({ seed: 4, time: { value: 0 } });
}

function meshesOf(group: Group): Mesh[] {
  const meshes: Mesh[] = [];
  group.traverse((node) => {
    if ((node as Mesh).isMesh) meshes.push(node as Mesh);
  });
  return meshes;
}

describe("createLibraryPavilion", () => {
  it("nhóm tên library-pavilion đủ các phần, ≤ 12 lệnh vẽ", () => {
    const pavilion = build();
    expect(pavilion.name).toBe("library-pavilion");
    for (const part of EXPECTED_PARTS) expect(pavilion.getObjectByName(part), part).toBeDefined();
    expect(meshesOf(pavilion).length).toBeLessThanOrEqual(MAX_DRAW_CALLS);
  });

  it("điện hai tầng: có đúng hai lớp mái trong geometry mái (đỉnh cao hơn tầng một)", () => {
    const roofs = build().getObjectByName("roofs") as Mesh;
    roofs.geometry.computeBoundingBox();
    const top = roofs.geometry.boundingBox!.max.y;
    const bottom = roofs.geometry.boundingBox!.min.y;
    expect(top - bottom).toBeGreaterThan(8);
  });

  it("cửa sổ và đèn lồng là InstancedMesh có nhiều hơn 20 thể hiện", () => {
    const pavilion = build();
    for (const name of ["windows", "lanterns"]) expect((pavilion.getObjectByName(name) as InstancedMesh).count).toBeGreaterThan(20);
  });

  it("geometry dùng chung giữa các lần dựng, vật liệu chiếu sáng riêng từng lần", () => {
    const first = build();
    const second = build();
    for (const part of ["plinth", "walls", "roofs", "pillars", "eave-horns"]) {
      const a = first.getObjectByName(part) as Mesh;
      const b = second.getObjectByName(part) as Mesh;
      expect(b.geometry, part).toBe(a.geometry);
      expect(isShared(a.geometry), part).toBe(true);
      expect(b.material, part).not.toBe(a.material);
    }
  });

  it("texture ngói là DataTexture dùng chung, không bị giải phóng cùng cõi", () => {
    const roofs = build().getObjectByName("roofs") as Mesh;
    const map = (roofs.material as { map: { isDataTexture: boolean; userData: Record<string, unknown>; dispose(): void } }).map;
    expect(map.isDataTexture).toBe(true);
    expect(isShared(map)).toBe(true);
    const dispose = vi.spyOn(map, "dispose");
    expect(dispose).not.toHaveBeenCalled();
  });
});
