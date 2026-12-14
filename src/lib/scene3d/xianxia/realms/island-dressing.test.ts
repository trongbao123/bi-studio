import { createHash } from "node:crypto";
import { Matrix4, Vector3, type InstancedMesh } from "three";
import { describe, expect, it } from "vitest";
import { createIslandDressing, mossWeight, rockTone, type KeepOutBox } from "@/lib/scene3d/xianxia/realms/island-dressing";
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

describe("lớp phủ đảo: vùng loại trừ (keepOut)", () => {
  const FROZEN: Record<string, string> = {
    "6:island-grass": "180:af93304b05a210cb",
    "6:island-trees": "41:938d165331ef67d8",
    "6:island-vines": "142:30c1b75c9aceb96c",
    "6:island-spikes": "40:3f894f51a8b51dfc",
    "9:island-grass": "180:9f780ccee10e8997",
    "9:island-trees": "41:5b83d01440a3d34f",
    "9:island-vines": "142:f16079022c28bb59",
    "9:island-spikes": "40:409ba3aeb6ddaabe",
  };
  const fingerprint = (mesh: InstancedMesh): string => `${mesh.count}:${createHash("sha256").update(Buffer.from((mesh.instanceMatrix.array as Float32Array).buffer)).digest("hex").slice(0, 16)}`;
  const BOX: KeepOutBox = { island: 0, min: [SKY_ISLANDS[0].at[0] - 12, SKY_ISLANDS[0].at[2] - 12], max: [SKY_ISLANDS[0].at[0] + 12, SKY_ISLANDS[0].at[2] + 12] };
  const canopyRadii = (mesh: InstancedMesh): number[] => {
    const matrix = new Matrix4();
    return Array.from({ length: mesh.count }, (_, index) => mesh.getMatrixAt(index, matrix) && new Vector3().setFromMatrixScale(matrix).x);
  };
  const inside = (point: Vector3, box: KeepOutBox, margin: number): boolean => point.x >= box.min[0] - margin && point.x <= box.max[0] + margin && point.z >= box.min[1] - margin && point.z <= box.max[1] + margin;

  it("không có vùng loại trừ: mọi lớp giữ nguyên từng byte như trước khi thêm tham số (seed 6 và 9)", () => {
    for (const seed of [6, 9]) {
      const group = createIslandDressing(SKY_ISLANDS, seed);
      for (const name of ["island-grass", "island-trees", "island-vines", "island-spikes"]) expect(fingerprint(group.getObjectByName(name) as InstancedMesh), `${seed}:${name}`).toBe(FROZEN[`${seed}:${name}`]);
    }
  });

  it("cây và cỏ của đảo bị loại trừ không nằm trong hộp (cây cộng cả bán kính tán), các đảo khác và dây leo/gai giữ nguyên", () => {
    const plain = createIslandDressing(SKY_ISLANDS, SEED);
    const cleared = createIslandDressing(SKY_ISLANDS, SEED, [BOX]);
    for (const name of ["island-trees", "island-grass"]) {
      const canopies = name === "island-trees" ? canopyRadii(cleared.getObjectByName(name) as InstancedMesh) : [];
      const before = positions(plain.getObjectByName(name) as InstancedMesh);
      const after = positions(cleared.getObjectByName(name) as InstancedMesh);
      expect(after.length, name).toBeLessThanOrEqual(before.length);
      expect(after.some((point, index) => before[index] === undefined || !point.equals(before[index])), name).toBe(true);
      after.forEach((point, index) => {
        if (SKY_ISLANDS.indexOf(owner(point)!) === 0) expect(inside(point, BOX, canopies[index] ?? 0), name).toBe(false);
      });
      const keptElsewhere = before.filter((point) => SKY_ISLANDS.indexOf(owner(point)!) !== 0);
      expect(after.filter((point) => SKY_ISLANDS.indexOf(owner(point)!) !== 0).length).toBe(keptElsewhere.length);
    }
    for (const name of ["island-vines", "island-spikes"]) expect(fingerprint(cleared.getObjectByName(name) as InstancedMesh)).toBe(fingerprint(plain.getObjectByName(name) as InstancedMesh));
  });
});
