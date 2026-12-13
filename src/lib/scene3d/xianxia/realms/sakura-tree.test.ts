import { Color, Matrix4, Vector3, type InstancedMesh, type Mesh, type MeshStandardMaterial } from "three";
import { describe, expect, it } from "vitest";
import { createSakuraGrove, sakuraSkeleton } from "@/lib/scene3d/xianxia/realms/sakura-tree";
import { BLOSSOM_SPOTS } from "@/lib/scene3d/xianxia/realms/tien-canh-layout";

const SEED = 4;
const TREE_HEIGHT = 6;
const MIN_BRANCHES = 14;
const MIN_CARDS_PER_TREE = 380;
const HOLLOW_CORE = 0.35;
const MAX_CORE_SHARE = 0.12;

describe("khung cây đào", () => {
  const skeleton = sakuraSkeleton(SEED, TREE_HEIGHT);

  it("có thân và nhiều cấp cành", () => {
    expect(skeleton.length).toBeGreaterThanOrEqual(MIN_BRANCHES);
    expect(Math.max(...skeleton.map((branch) => branch.depth))).toBeGreaterThanOrEqual(3);
  });

  it("cành nối liền: điểm đầu mỗi cành con trùng điểm cuối một cành khác", () => {
    const ends = skeleton.map((branch) => branch.to.join(","));
    for (const branch of skeleton.filter((item) => item.depth > 0)) expect(ends).toContain(branch.from.join(","));
  });

  it("cành càng sâu càng mảnh và ngọn cao quá nửa thân", () => {
    const byDepth = (depth: number) => skeleton.filter((branch) => branch.depth === depth).map((branch) => branch.radius);
    expect(Math.max(...byDepth(2))).toBeLessThan(Math.min(...byDepth(0)));
    expect(Math.max(...skeleton.map((branch) => branch.to[1]))).toBeGreaterThan(TREE_HEIGHT * 0.6);
  });

  it("tất định theo seed", () => {
    expect(sakuraSkeleton(SEED, TREE_HEIGHT)).toEqual(skeleton);
    expect(sakuraSkeleton(SEED + 1, TREE_HEIGHT)).not.toEqual(skeleton);
  });
});

describe("rừng đào", () => {
  const grove = createSakuraGrove(SEED, BLOSSOM_SPOTS);
  const blossoms = grove.getObjectByName("sakura-blossoms") as InstancedMesh;
  const trunks = grove.getObjectByName("sakura-trunks") as Mesh;

  it("thân cành là một mesh gộp, chùm hoa là một InstancedMesh", () => {
    expect(trunks.isMesh).toBe(true);
    expect(trunks.geometry.getAttribute("position").count).toBeGreaterThan(BLOSSOM_SPOTS.length * MIN_BRANCHES * 8);
    expect(blossoms.isInstancedMesh).toBe(true);
    expect(blossoms.count).toBeGreaterThanOrEqual(BLOSSOM_SPOTS.length * MIN_CARDS_PER_TREE);
  });

  it("cánh hoa là tấm có alpha cắt (lỗ trống), vật liệu hồng sáng", () => {
    const material = blossoms.material as MeshStandardMaterial;
    expect(material.alphaTest).toBeGreaterThan(0);
    expect(material.map).not.toBeNull();
    expect(material.color.r).toBeGreaterThan(material.color.g);
  });

  it("chùm hoa ở vỏ tán, giữa tán thưa (có lỗ trống), mọi tấm nằm gần một gốc cây", () => {
    const matrix = new Matrix4();
    const point = new Vector3();
    const buckets = BLOSSOM_SPOTS.map(() => [] as Vector3[]);
    for (let index = 0; index < blossoms.count; index++) {
      blossoms.getMatrixAt(index, matrix);
      point.setFromMatrixPosition(matrix);
      const nearest = BLOSSOM_SPOTS.map((spot) => Math.hypot(point.x - spot.x, point.z - spot.z));
      const tree = nearest.indexOf(Math.min(...nearest));
      expect(nearest[tree]).toBeLessThan(8);
      buckets[tree].push(point.clone());
    }
    for (const [tree, points] of buckets.entries()) {
      expect(points.length).toBeGreaterThanOrEqual(MIN_CARDS_PER_TREE);
      const center = points.reduce((sum, item) => sum.add(item), new Vector3()).multiplyScalar(1 / points.length);
      const radii = points.map((item) => item.distanceTo(center));
      const crown = Math.max(...radii);
      const core = radii.filter((radius) => radius < crown * HOLLOW_CORE).length / radii.length;
      expect(core, `cây ${tree}`).toBeLessThan(MAX_CORE_SHARE);
    }
  });

  it("tấm hoa quay nhiều hướng khác nhau", () => {
    const matrix = new Matrix4();
    const normals = Array.from({ length: 40 }, (_, index) => {
      blossoms.getMatrixAt(index * 7, matrix);
      return new Vector3(0, 0, 1).transformDirection(matrix);
    });
    const mean = normals.reduce((sum, item) => sum.add(item), new Vector3()).multiplyScalar(1 / normals.length);
    expect(mean.length()).toBeLessThan(0.6);
  });

  it("có sắc hồng nhiều tông theo instance", () => {
    expect(blossoms.instanceColor).not.toBeNull();
    const tones = new Set<number>();
    const color = new Color();
    for (let index = 0; index < 60; index++) {
      blossoms.getColorAt(index, color);
      tones.add(Math.round(color.g * 20));
    }
    expect(tones.size).toBeGreaterThan(3);
  });
});
