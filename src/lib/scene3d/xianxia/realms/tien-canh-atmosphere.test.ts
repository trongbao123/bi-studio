import { Matrix4, Vector3, type BufferGeometry, type InstancedMesh, type Material, type Mesh, type ShaderMaterial } from "three";
import { describe, expect, it, vi } from "vitest";
import { FILM_QUALITY } from "@/lib/scene3d/xianxia/quality";
import {
  createTienCanhAtmosphere,
  LANTERN_BOX,
  LANTERN_CLUSTERS,
  LANTERN_COUNT,
  lanternAnchor,
  lanternPosition,
  PETAL_BOX,
  PETAL_COUNT,
  petalAnchor,
  STAR_COUNT,
} from "@/lib/scene3d/xianxia/realms/tien-canh-atmosphere";
import { PARTICLE_BASE_KEY, visibleCount } from "@/lib/scene3d/xianxia/realms/particles";
import { ISLAND_TOP_Y } from "@/lib/scene3d/xianxia/realms/scenery";
import { BLOSSOM_SPOTS, PAGODA_ORIGIN } from "@/lib/scene3d/xianxia/realms/tien-canh-layout";

const SEED = 9;
const SAMPLE_TIMES = Array.from({ length: 40 }, (_, step) => step * 2.3);
const LANTERN_SAMPLE_INDEXES = [0, 1, 17, 59, LANTERN_COUNT - 1];
const NEAR_DEPTH = -100;
const PETAL_TREE_REACH = 12;

function inside(point: readonly number[], box: { min: readonly number[]; max: readonly number[] }): boolean {
  return point.every((value, axis) => value >= box.min[axis] && value <= box.max[axis]);
}

function instancePosition(mesh: InstancedMesh, index: number): Vector3 {
  const matrix = new Matrix4();
  mesh.getMatrixAt(index, matrix);
  return new Vector3().setFromMatrixPosition(matrix);
}

describe("số hạt", () => {
  it("hằng số theo brief", () => {
    expect([LANTERN_COUNT, PETAL_COUNT, STAR_COUNT]).toEqual([90, 180, 2000]);
  });

  it("visibleCount = round(base × density)", () => {
    expect(visibleCount(90, 0.5)).toBe(45);
    expect(visibleCount(180, 0.4)).toBe(72);
    expect(visibleCount(90, 1)).toBe(90);
    expect(visibleCount(90, 0)).toBe(0);
  });

  it("setQuality đặt count của đèn lồng, quầng đèn và hoa đào theo particleDensity", () => {
    const atmosphere = createTienCanhAtmosphere({ seed: SEED });
    const lanterns = atmosphere.group.getObjectByName("sky-lanterns") as InstancedMesh;
    const halos = atmosphere.group.getObjectByName("sky-lantern-glow") as InstancedMesh;
    const petals = atmosphere.group.getObjectByName("petals") as InstancedMesh;
    atmosphere.setQuality({ ...FILM_QUALITY, particleDensity: 0.5 });
    expect([lanterns.count, halos.count, petals.count]).toEqual([45, 45, 90]);
    atmosphere.setQuality(FILM_QUALITY);
    expect([lanterns.count, halos.count, petals.count]).toEqual([LANTERN_COUNT, LANTERN_COUNT, PETAL_COUNT]);
  });
});

describe("bố cục đèn lồng theo cụm (8v)", () => {
  const anchors = Array.from({ length: LANTERN_COUNT }, (_, index) => lanternAnchor(SEED, index));

  it("mỗi đèn nằm trong bán kính cụm của nó, cụm nằm trong hộp", () => {
    for (const cluster of LANTERN_CLUSTERS) {
      expect(cluster.center[0] - cluster.radius).toBeGreaterThanOrEqual(LANTERN_BOX.min[0]);
      expect(cluster.center[0] + cluster.radius).toBeLessThanOrEqual(LANTERN_BOX.max[0]);
      expect(cluster.center[1] - cluster.radius).toBeGreaterThanOrEqual(LANTERN_BOX.min[2]);
      expect(cluster.center[1] + cluster.radius).toBeLessThanOrEqual(LANTERN_BOX.max[2]);
    }
    for (const anchor of anchors) {
      const cluster = LANTERN_CLUSTERS[anchor.cluster];
      expect(Math.hypot(anchor.x - cluster.center[0], anchor.z - cluster.center[1])).toBeLessThanOrEqual(cluster.radius + 1e-6);
    }
  });

  it("đủ mọi cụm có đèn và tổng chia cụm bằng LANTERN_COUNT", () => {
    const perCluster = LANTERN_CLUSTERS.map((_, id) => anchors.filter((anchor) => anchor.cluster === id).length);
    expect(perCluster.every((count) => count > 0)).toBe(true);
    expect(perCluster.reduce((sum, count) => sum + count, 0)).toBe(LANTERN_COUNT);
  });

  it("chỉ vài đèn gần camera (to, sáng), phần lớn ở xa", () => {
    const near = anchors.filter((anchor) => anchor.z > NEAR_DEPTH).length;
    expect(near).toBeGreaterThanOrEqual(3);
    expect(near).toBeLessThanOrEqual(12);
    expect(anchors.filter((anchor) => anchor.z < -150).length).toBeGreaterThan(LANTERN_COUNT * 0.5);
  });

  it("đèn trôi theo gió: cùng một đèn đổi x qua một chu kỳ", () => {
    const xs = Array.from({ length: 200 }, (_, step) => lanternPosition(SEED, 20, step * 0.8)[0]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(8);
  });
});

describe("hoa đào quanh cây (8v)", () => {
  it("hộp hoa đào không chìm dưới mặt đảo", () => {
    expect(PETAL_BOX.min[1]).toBeGreaterThanOrEqual(ISLAND_TOP_Y);
  });

  const spots = BLOSSOM_SPOTS.map((spot) => [PAGODA_ORIGIN[0] + spot.x, PAGODA_ORIGIN[2] + spot.z]);

  it("mỗi cánh hoa neo quanh một gốc cây, không rải khắp trời", () => {
    for (let index = 0; index < PETAL_COUNT; index++) {
      const anchor = petalAnchor(SEED, index);
      const reach = Math.min(...spots.map(([x, z]) => Math.hypot(anchor.x - x, anchor.z - z)));
      expect(reach).toBeLessThanOrEqual(PETAL_TREE_REACH);
    }
  });

  it("cánh hoa trôi theo gió: x đổi qua chu kỳ rơi, và vẫn trong hộp", () => {
    const atmosphere = createTienCanhAtmosphere({ seed: SEED });
    const petals = atmosphere.group.getObjectByName("petals") as InstancedMesh;
    const xs: number[] = [];
    for (let step = 0; step < 120; step++) {
      atmosphere.update(step * 0.5);
      const position = instancePosition(petals, 3);
      xs.push(position.x);
      expect(inside(position.toArray(), PETAL_BOX)).toBe(true);
    }
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(4);
  });
});

describe("lanternPosition", () => {
  it("tất định theo (seed, index, t)", () => {
    expect(lanternPosition(SEED, 3, 12.5)).toEqual(lanternPosition(SEED, 3, 12.5));
    expect(lanternPosition(SEED, 3, 12.5)).not.toEqual(lanternPosition(SEED + 1, 3, 12.5));
    expect(lanternPosition(SEED, 3, 12.5)).not.toEqual(lanternPosition(SEED, 4, 12.5));
  });

  it("luôn nằm trong hộp", () => {
    for (const index of LANTERN_SAMPLE_INDEXES) {
      for (const t of SAMPLE_TIMES) expect(inside(lanternPosition(SEED, index, t), LANTERN_BOX)).toBe(true);
    }
  });

  it("trong một chu kỳ y tăng theo t rồi quay về đáy hộp", () => {
    const heights = Array.from({ length: 4000 }, (_, step) => lanternPosition(SEED, 7, step * 0.1)[1]);
    const wraps = heights.flatMap((height, step) => (step > 0 && height < heights[step - 1] ? [step] : []));
    expect(wraps.length).toBeGreaterThanOrEqual(1);
    const risingRun = heights.slice(0, wraps[0]);
    expect(risingRun.every((height, step) => step === 0 || height > risingRun[step - 1])).toBe(true);
    const bottomThird = LANTERN_BOX.min[1] + (LANTERN_BOX.max[1] - LANTERN_BOX.min[1]) / 3;
    expect(heights[wraps[0]]).toBeLessThan(bottomThird);
    expect(heights[wraps[0] - 1]).toBeGreaterThan(LANTERN_BOX.max[1] - (LANTERN_BOX.max[1] - LANTERN_BOX.min[1]) / 10);
  });
});

describe("createTienCanhAtmosphere", () => {
  it("vừa dựng đã đặt sẵn đèn lồng theo t=0, không chồng ở gốc toạ độ", () => {
    const atmosphere = createTienCanhAtmosphere({ seed: SEED });
    const lanterns = atmosphere.group.getObjectByName("sky-lanterns") as InstancedMesh;
    const built = instancePosition(lanterns, 11).toArray();
    atmosphere.update(0);
    expect(built).toEqual(instancePosition(lanterns, 11).toArray());
    expect(built).not.toEqual([0, 0, 0]);
  });

  it("hoa đào luôn nằm trong hộp", () => {
    const atmosphere = createTienCanhAtmosphere({ seed: SEED });
    const petals = atmosphere.group.getObjectByName("petals") as InstancedMesh;
    for (const t of SAMPLE_TIMES) {
      atmosphere.update(t);
      for (const index of [0, 5, 123, PETAL_COUNT - 1]) expect(inside(instancePosition(petals, index).toArray(), PETAL_BOX)).toBe(true);
    }
  });

  it("đèn lồng trong cảnh nằm đúng lanternPosition", () => {
    const atmosphere = createTienCanhAtmosphere({ seed: SEED });
    const lanterns = atmosphere.group.getObjectByName("sky-lanterns") as InstancedMesh;
    atmosphere.update(21.4);
    const placed = instancePosition(lanterns, 11).toArray();
    placed.forEach((value, axis) => expect(value).toBeCloseTo(lanternPosition(SEED, 11, 21.4)[axis], 3));
  });

  it("update(t) đặt uTime của cực quang = t", () => {
    const atmosphere = createTienCanhAtmosphere({ seed: SEED });
    const aurora = atmosphere.group.getObjectByName("aurora") as Mesh;
    atmosphere.update(7.25);
    expect((aurora.material as ShaderMaterial).uniforms.uTime.value).toBe(7.25);
  });

  it("cùng seed, cùng t thì ma trận instance 0 bằng nhau; khác t thì khác", () => {
    const first = createTienCanhAtmosphere({ seed: SEED });
    const second = createTienCanhAtmosphere({ seed: SEED });
    first.update(5.5);
    second.update(5.5);
    for (const name of ["sky-lanterns", "petals"]) {
      const left = first.group.getObjectByName(name) as InstancedMesh;
      const right = second.group.getObjectByName(name) as InstancedMesh;
      expect(instancePosition(left, 0).toArray()).toEqual(instancePosition(right, 0).toArray());
    }
    const before = instancePosition(first.group.getObjectByName("petals") as InstancedMesh, 0).toArray();
    first.update(9.5);
    expect(instancePosition(first.group.getObjectByName("petals") as InstancedMesh, 0).toArray()).not.toEqual(before);
  });

  it("dispose giải phóng mỗi geometry/material đúng một lần", () => {
    const atmosphere = createTienCanhAtmosphere({ seed: SEED });
    const disposables = new Set<{ dispose(): void }>();
    atmosphere.group.traverse((node) => {
      const holder = node as { geometry?: BufferGeometry; material?: Material | Material[] };
      if (holder.geometry) disposables.add(holder.geometry);
      const materials = Array.isArray(holder.material) ? holder.material : holder.material ? [holder.material] : [];
      materials.forEach((material) => disposables.add(material));
    });
    const spies = [...disposables].map((item) => vi.spyOn(item, "dispose"));
    expect(spies.length).toBeGreaterThanOrEqual(5);
    atmosphere.dispose();
    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
  });

  it("đèn lồng, quầng đèn lồng và hoa đào gắn markParticles với số hạt gốc", () => {
    const atmosphere = createTienCanhAtmosphere({ seed: SEED });
    const baseOf = (name: string) => atmosphere.group.getObjectByName(name)!.userData[PARTICLE_BASE_KEY];
    expect(baseOf("sky-lanterns")).toBe(LANTERN_COUNT);
    expect(baseOf("sky-lantern-glow")).toBe(LANTERN_COUNT);
    expect(baseOf("petals")).toBe(PETAL_COUNT);
  });
});
