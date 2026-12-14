import { Box3, type Group, type InstancedMesh, Mesh } from "three";
import { describe, expect, it } from "vitest";
import { createFloatingIslands, type IslandSpec } from "@/lib/scene3d/xianxia/realms/tien-canh-vista";

const UP_FACING = 0.9;
const DOWN_FACING = -0.3;
const MOSS_GREEN_LEAD = 0.04;

function greenLead(normalTest: (normalY: number) => boolean): number {
  const islands = createFloatingIslands(3, { value: 0 });
  let sum = 0;
  let count = 0;
  islands.traverse((node) => {
    const mesh = node as Mesh;
    if (mesh.name !== "sky-island") return;
    const normals = mesh.geometry.getAttribute("normal");
    const colors = mesh.geometry.getAttribute("color");
    for (let index = 0; index < colors.count; index++) {
      if (!normalTest(normals.getY(index))) continue;
      sum += colors.getY(index) - colors.getZ(index) * 0.5 - colors.getX(index) * 0.5;
      count += 1;
    }
  });
  return count === 0 ? 0 : sum / count;
}

describe("AC-2 đảo bay có rêu theo pháp tuyến", () => {
  it("mặt hướng lên xanh rêu hơn hẳn mặt dưới/mặt đứng", () => {
    const top = greenLead((normalY) => normalY > UP_FACING);
    const underside = greenLead((normalY) => normalY < DOWN_FACING);
    expect(top - underside).toBeGreaterThan(MOSS_GREEN_LEAD);
  });
});

describe("createFloatingIslands: bộ đảo mặc định giữ nguyên khi thêm tham số", () => {
  const SNAPSHOT = {
    meshes: 76,
    vertices: 228_928,
    names: ["", "eave-horns", "island-dressing", "island-grass", "island-spikes", "island-trees", "island-vines", "lanterns", "orb", "pillars", "plinth", "roofs", "sky-island", "sky-islands", "sky-pagoda", "walls", "waterfall", "windows"],
  };

  function inventoryOf(group: Group): typeof SNAPSHOT {
    const names = new Set<string>();
    let meshes = 0;
    let vertices = 0;
    group.traverse((node) => {
      names.add(node.name);
      const mesh = node as InstancedMesh;
      if (!mesh.isMesh) return;
      meshes += 1;
      vertices += mesh.geometry.getAttribute("position").count * (mesh.isInstancedMesh ? mesh.count : 1);
    });
    return { meshes, vertices, names: [...names].sort() };
  }

  it("seed 3 và 5: số mesh, tổng số đỉnh, tên nhóm đúng bản chốt từ code cũ", () => {
    for (const seed of [3, 5]) expect(inventoryOf(createFloatingIslands(seed, { value: 0 }))).toEqual(SNAPSHOT);
  });
});

describe("createFloatingIslands: bộ đảo và mặt nước tuỳ biến", () => {
  const SPECS: readonly IslandSpec[] = [
    { at: [0, 10, -50], radius: 12, pagodaScale: 0, waterfall: true, pillar: false, facing: Math.PI / 2 },
    { at: [40, 0, -60], radius: 8, pagodaScale: 0.3, waterfall: false, pillar: false },
  ];
  const WATER_TOP_Y = -30;

  it("dựng đúng số đảo theo specs và chân thác chạm waterTop", () => {
    const group = createFloatingIslands(3, { value: 0 }, SPECS, WATER_TOP_Y);
    const islands: Mesh[] = [];
    const falls: Group[] = [];
    group.traverse((node) => {
      if (node.name === "sky-island") islands.push(node as Mesh);
      if (node.name === "waterfall") falls.push(node as Group);
    });
    expect(islands).toHaveLength(SPECS.length);
    expect(falls).toHaveLength(1);
    expect(new Box3().setFromObject(falls[0]).min.y).toBeLessThanOrEqual(WATER_TOP_Y);
  });

  it("facing của đặc tả quyết định phía thác (không ngẫu nhiên)", () => {
    const group = createFloatingIslands(3, { value: 0 }, SPECS, WATER_TOP_Y);
    const fall = group.getObjectByName("waterfall")!;
    expect(fall.position.z).toBeGreaterThan(SPECS[0].at[2]);
    expect(Math.abs(fall.position.x - SPECS[0].at[0])).toBeLessThan(1);
  });

  it("bộ đảo khác nhau không dùng chung kế hoạch thân đảo đã cache", () => {
    const standard = createFloatingIslands(3, { value: 0 });
    const custom = createFloatingIslands(3, { value: 0 }, SPECS, WATER_TOP_Y);
    const first = standard.getObjectByName("sky-island") as Mesh;
    const second = custom.getObjectByName("sky-island") as Mesh;
    expect(second.geometry).not.toBe(first.geometry);
    const again = createFloatingIslands(3, { value: 0 }, SPECS, WATER_TOP_Y).getObjectByName("sky-island") as Mesh;
    expect(again.geometry).toBe(second.geometry);
  });
});
