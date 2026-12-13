import { Group, type InstancedMesh, type Mesh } from "three";
import { describe, expect, it } from "vitest";
import { RIGHT_CLIFF_X, seabedHeight } from "@/lib/scene3d/xianxia/realms/day-bien-layout";
import { coralBranches, createReef, REEF_CORALS, SEAWEED_COUNT, type CoralSpec } from "@/lib/scene3d/xianxia/realms/reef";

const SEED = 9;
const BOX_HALF_PER_SCALE = 0.75;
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

  it("mọi đoạn của mọi san hô trong sổ nằm trong hộp quanh `at` (cạnh hộp = scale × 1,5, nửa cạnh = scale × 0,75)", () => {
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

describe("rạn chừa chỗ cho vách vực", () => {
  const CLIFF_CLEARANCE = 16;

  it("mọi đầu đoạn của mọi khóm cách vách phải ít nhất 16 đơn vị", () => {
    for (const spec of REEF_CORALS) {
      for (const segment of coralBranches(SEED, spec)) expect(Math.max(segment.from[0], segment.to[0])).toBeLessThanOrEqual(RIGHT_CLIFF_X - CLIFF_CLEARANCE);
    }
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

  const luminanceOf = (red: number, green: number, blue: number): number => 0.3 * red + 0.59 * green + 0.11 * blue;
  const NEAR_BASE = 0.12;
  const NEAR_TIP = 0.45;
  const TIP_TO_BASE_RATIO = 2.5;

  /** Độ sáng (so với độ sáng màu gốc của khóm) trung bình của các đỉnh gần gốc và các đỉnh xa gốc. */
  const brightnessNearAndFar = (kind: CoralSpec["kind"]): { base: number; tip: number } => {
    const mesh = createReef({ seed: SEED, time: { value: 0 } }).getObjectByName(`coral-${kind}`) as Mesh;
    const specs = REEF_CORALS.filter((spec) => spec.kind === kind);
    const positions = mesh.geometry.getAttribute("position");
    const colors = mesh.geometry.getAttribute("color");
    const near: number[] = [];
    const far: number[] = [];
    for (let vertex = 0; vertex < positions.count; vertex += 1) {
      const owner = specs.reduce((best, spec) => (Math.hypot(positions.getX(vertex) - spec.at[0], positions.getZ(vertex) - spec.at[2]) < Math.hypot(positions.getX(vertex) - best.at[0], positions.getZ(vertex) - best.at[2]) ? spec : best));
      const reach = Math.hypot(positions.getX(vertex) - owner.at[0], positions.getY(vertex) - owner.at[1], positions.getZ(vertex) - owner.at[2]) / owner.scale;
      const level = luminanceOf(colors.getX(vertex), colors.getY(vertex), colors.getZ(vertex)) / luminanceOf(...owner.hue);
      if (reach < NEAR_BASE) near.push(level);
      if (reach > NEAR_TIP) far.push(level);
    }
    const mean = (values: number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;
    expect(near.length).toBeGreaterThan(0);
    expect(far.length).toBeGreaterThan(0);
    return { base: mean(near), tip: mean(far) };
  };

  it.each(KINDS)("%s: màu đỉnh sáng hơn màu gốc rõ rệt (gradient đầu ngọn)", (kind) => {
    const { base, tip } = brightnessNearAndFar(kind);
    expect(tip).toBeGreaterThanOrEqual(base * TIP_TO_BASE_RATIO);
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
