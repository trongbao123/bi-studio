import { Matrix4, Vector3, type InstancedMesh } from "three";
import { describe, expect, it } from "vitest";
import { createIslandDressing, mossWeight, rockTone } from "@/lib/scene3d/xianxia/realms/island-dressing";
import { SKY_ISLANDS, type IslandSpec } from "@/lib/scene3d/xianxia/realms/tien-canh-vista";

const SEED = 6;
const GRASS_MIN = 10;
const VINES_MIN = 6;
const SPIKES_MIN = 8;
const TREE_MIN_ABOVE_TOP = 0.2;

const dressing = createIslandDressing(SKY_ISLANDS, SEED);
const layer = (name: string): InstancedMesh => dressing.getObjectByName(name) as InstancedMesh;

function positions(mesh: InstancedMesh): Vector3[] {
  const matrix = new Matrix4();
  return Array.from({ length: mesh.count }, (_, index) => mesh.getMatrixAt(index, matrix) && new Vector3().setFromMatrixPosition(matrix));
}

function owner(point: Vector3): IslandSpec | undefined {
  return SKY_ISLANDS.find((spec) => Math.hypot(point.x - spec.at[0], point.z - spec.at[2]) <= spec.radius * 1.05 && point.y <= spec.at[1] + 3 && point.y >= spec.at[1] - spec.radius * 1.3);
}

describe("lớp phủ đảo xa (8v)", () => {
  it("rêu cỏ mọc trên mặt đảo, dây leo rủ dưới mép, đá nhọn ở đáy", () => {
    expect(layer("island-grass").count).toBeGreaterThanOrEqual(SKY_ISLANDS.length * GRASS_MIN);
    expect(layer("island-vines").count).toBeGreaterThanOrEqual(SKY_ISLANDS.length * VINES_MIN);
    const floating = SKY_ISLANDS.filter((spec) => !spec.pillar).length;
    expect(layer("island-spikes").count).toBeGreaterThanOrEqual(floating * SPIKES_MIN);
  });

  it("mỗi phần tử thuộc một đảo: cỏ ở trên mặt, dây và gai ở dưới mặt", () => {
    for (const point of positions(layer("island-grass"))) {
      const spec = owner(point)!;
      expect(spec).toBeDefined();
      expect(point.y).toBeGreaterThanOrEqual(spec.at[1] - 0.5);
    }
    for (const name of ["island-vines", "island-spikes"]) {
      for (const point of positions(layer(name))) {
        const spec = owner(point)!;
        expect(spec).toBeDefined();
        expect(point.y).toBeLessThanOrEqual(spec.at[1]);
      }
    }
  });

  it("tất định theo seed", () => {
    const again = createIslandDressing(SKY_ISLANDS, SEED);
    expect(positions(again.getObjectByName("island-vines") as InstancedMesh)[3].toArray()).toEqual(positions(layer("island-vines"))[3].toArray());
  });
});

describe("vân đá dọc (8v)", () => {
  const spread = (values: number[]) => Math.max(...values) - Math.min(...values);
  const steps = Array.from({ length: 48 }, (_, index) => index * 0.35);

  it("độ sáng đá đổi mạnh theo ngang, ít đổi theo đứng", () => {
    const across = spread(steps.map((x) => rockTone(x, 2, 1.3)));
    const along = spread(steps.map((y) => rockTone(3.1, y, 1.3)));
    expect(across).toBeGreaterThan(0.3);
    expect(along).toBeLessThan(across * 0.6);
  });

  it("nằm trong dải sáng hợp lý", () => {
    for (const x of steps) {
      const tone = rockTone(x, x * 0.5, -x);
      expect(tone).toBeGreaterThan(0.3);
      expect(tone).toBeLessThan(1.5);
    }
  });
});

describe("AC-2 rêu và cây trên đảo", () => {
  it("rêu chỉ phủ mặt hướng lên: trọng số 0 ở mặt đứng/mặt dưới, gần 1 ở mặt trên, tăng đơn điệu", () => {
    expect(mossWeight(-1)).toBe(0);
    expect(mossWeight(0)).toBe(0);
    expect(mossWeight(1)).toBeGreaterThan(0.9);
    const samples = [0.2, 0.4, 0.6, 0.8, 1].map(mossWeight);
    samples.slice(1).forEach((value, index) => expect(value).toBeGreaterThanOrEqual(samples[index]));
  });

  it("có lớp cây nhỏ mọc trên mặt đảo, mỗi đảo vài cây", () => {
    const trees = dressing.getObjectByName("island-trees") as InstancedMesh | undefined;
    expect(trees).toBeDefined();
    expect(trees!.count).toBeGreaterThanOrEqual(SKY_ISLANDS.length * 3);
    for (const point of positions(trees!)) {
      const spec = owner(point)!;
      expect(spec).toBeDefined();
      expect(point.y).toBeGreaterThanOrEqual(spec.at[1] + TREE_MIN_ABOVE_TOP);
    }
  });
});
