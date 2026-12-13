import { Group, type InstancedMesh, type Mesh } from "three";
import { describe, expect, it } from "vitest";
import { seabedHeight } from "@/lib/scene3d/xianxia/realms/day-bien-layout";
import { coralBranches, createReef, REEF_CORALS, SEAWEED_COUNT, type CoralSpec } from "@/lib/scene3d/xianxia/realms/reef";

const SEED = 9;
const BOX_HALF_PER_SCALE = 1.5;
const SEABED_TOLERANCE = 0.5;
const CORAL_DRAW_BUDGET = 6;
const WARM_RED_FLOOR = 0.6;
const WARM_SHARE = 0.5;
const KINDS: readonly CoralSpec["kind"][] = ["branch", "fan", "brain", "anemone"];

const probeSpec = (kind: CoralSpec["kind"]): CoralSpec => ({ at: [3, 1, -4], kind, scale: 2.5, hue: [0.9, 0.4, 0.5] });

describe("coralBranches", () => {
  it.each(KINDS)("%s: tất định theo seed và có đoạn bán kính dương", (kind) => {
    const first = coralBranches(SEED, probeSpec(kind));
    expect(first.length).toBeGreaterThan(0);
    expect(coralBranches(SEED, probeSpec(kind))).toEqual(first);
    for (const segment of first) expect(segment.radius).toBeGreaterThan(0);
  });

  it("seed khác cho san hô nhánh khác", () => {
    expect(coralBranches(SEED + 1, probeSpec("branch"))).not.toEqual(coralBranches(SEED, probeSpec("branch")));
  });

  it("mọi đoạn của mọi san hô trong sổ nằm trong hộp quanh `at` (nửa cạnh = scale × 1,5)", () => {
    for (const spec of REEF_CORALS) {
      const half = spec.scale * BOX_HALF_PER_SCALE;
      for (const segment of coralBranches(SEED, spec)) {
        for (const end of [segment.from, segment.to]) {
          end.forEach((value, axis) => expect(Math.abs(value - spec.at[axis])).toBeLessThanOrEqual(half));
        }
      }
    }
  });
});

describe("REEF_CORALS", () => {
  it("đủ bốn loại, màu hợp lệ, đa số tông ấm, mọc sát đáy", () => {
    expect(new Set(REEF_CORALS.map((spec) => spec.kind))).toEqual(new Set(KINDS));
    for (const spec of REEF_CORALS) {
      expect(spec.hue.every((channel) => channel >= 0 && channel <= 1)).toBe(true);
      expect(Math.abs(spec.at[1] - seabedHeight(spec.at[0], spec.at[2]))).toBeLessThanOrEqual(SEABED_TOLERANCE);
    }
    const warm = REEF_CORALS.filter((spec) => spec.hue[0] >= WARM_RED_FLOOR).length;
    expect(warm / REEF_CORALS.length).toBeGreaterThanOrEqual(WARM_SHARE);
  });
});

describe("createReef", () => {
  const build = (): Group => createReef({ seed: SEED, time: { value: 0 } });

  it("nhóm tên reef, san hô ≤ 6 lệnh vẽ và một lớp rong instanced", () => {
    const reef = build();
    expect(reef.name).toBe("reef");
    const meshes: Mesh[] = [];
    reef.traverse((node) => {
      if ((node as Mesh).isMesh) meshes.push(node as Mesh);
    });
    const seaweed = meshes.filter((mesh) => (mesh as InstancedMesh).isInstancedMesh);
    expect(seaweed).toHaveLength(1);
    expect(meshes.length - seaweed.length).toBeLessThanOrEqual(CORAL_DRAW_BUDGET);
  });

  it("rong đủ SEAWEED_COUNT và đánh dấu hạt gốc (số hiện theo mật độ do cõi đặt, conformance (d) kiểm)", () => {
    const seaweed = build().getObjectByName("seaweed") as InstancedMesh;
    expect(seaweed.count).toBe(SEAWEED_COUNT);
    expect(seaweed.userData.particleBase).toBe(SEAWEED_COUNT);
  });
});

describe("san hô phát quang và đặc hơn (góp ý V Task 4)", () => {
  const TRIANGLES_PER_PRISM = 10;
  const MAX_FAN_RIBS = 16;
  const GRADIENT_RATIO = 3;
  const DECILE = 0.1;

  const luminances = (mesh: Mesh): number[] => {
    const colors = mesh.geometry.getAttribute("color");
    return Array.from({ length: colors.count }, (_, index) => 0.3 * colors.getX(index) + 0.59 * colors.getY(index) + 0.11 * colors.getZ(index)).sort((first, second) => first - second);
  };

  it.each(KINDS)("%s: màu đỉnh sáng hơn màu gốc rõ rệt (gradient đầu ngọn)", (kind) => {
    const mesh = createReef({ seed: SEED, time: { value: 0 } }).getObjectByName(`coral-${kind}`) as Mesh;
    const sorted = luminances(mesh);
    const edge = Math.max(1, Math.floor(sorted.length * DECILE));
    const dark = sorted.slice(0, edge).reduce((sum, value) => sum + value, 0) / edge;
    const bright = sorted.slice(-edge).reduce((sum, value) => sum + value, 0) / edge;
    expect(bright).toBeGreaterThanOrEqual(dark * GRADIENT_RATIO);
  });

  it("quạt là màng liền trên ít xương, không phải lưới đan", () => {
    const fans = REEF_CORALS.filter((spec) => spec.kind === "fan");
    const ribTriangles = fans.reduce((sum, spec) => {
      const ribs = coralBranches(SEED, spec).length;
      expect(ribs).toBeLessThanOrEqual(MAX_FAN_RIBS);
      return sum + ribs * TRIANGLES_PER_PRISM;
    }, 0);
    const mesh = createReef({ seed: SEED, time: { value: 0 } }).getObjectByName("coral-fan") as Mesh;
    expect(mesh.geometry.getIndex()!.count / 3).toBeGreaterThan(ribTriangles * 2);
  });
});
