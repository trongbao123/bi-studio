import { Mesh, type BufferGeometry, type Material, type Object3D, type Texture } from "three";
import { describe, expect, it, vi } from "vitest";
import { createPathTrack, flightPoint, type FlightPath, type Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import { makeTrailGeometry } from "@/lib/scene3d/xianxia/phoenix-geometry";
import { blendHeading, createPhoenix, phoenixPose, PHOENIX_TRAIL, TRAIL_STEP_SEC } from "@/lib/scene3d/xianxia/phoenix";
import { FILM_QUALITY } from "@/lib/scene3d/xianxia/quality";

const PATH_A: FlightPath = { center: [0, 2, 0], radius: [10, 3, 8], speed: 6, seed: 1 };
const PATH_B: FlightPath = { center: [4, 1, -3], radius: [8, 2, 12], speed: 5, seed: 2 };
const PATH_C: FlightPath = { center: [-5, 2, 2], radius: [12, 3, 9], speed: 7, seed: 3 };
const PATH_D: FlightPath = { center: [2, -1, 6], radius: [9, 2, 10], speed: 4, seed: 4 };
const PATH_E: FlightPath = { center: [0, 3, -6], radius: [11, 4, 7], speed: 6, seed: 5 };
const MAX_SPEED = 7;
const FRAME_SEC = 1 / 60;
const WING_LIMIT = 1.1;
const FLOAT32_TOLERANCE = 1e-4;
const VERTICES_PER_TRAIL_POINT = 2;
const INDICES_PER_TRAIL_SEGMENT = 6;

function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function angleGap(a: number, b: number): number {
  return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
}

function trailMesh(object: Object3D): Mesh {
  return object.getObjectByName("phoenix-trail") as Mesh;
}

function trailPointCount(object: Object3D): number {
  return trailMesh(object).geometry.drawRange.count / INDICES_PER_TRAIL_SEGMENT + 1;
}

function trailPoint(object: Object3D, index: number): Vec3 {
  const position = trailMesh(object).geometry.getAttribute("position");
  const vertex = VERTICES_PER_TRAIL_POINT * index;
  return [position.getX(vertex), position.getY(vertex), position.getZ(vertex)];
}

describe("phoenixPose", () => {
  it("tất định theo (path, t)", () => {
    expect(phoenixPose(PATH_A, 3.3)).toEqual(phoenixPose(PATH_A, 3.3));
    expect(phoenixPose(PATH_A, 3.3).position).toEqual(flightPoint(PATH_A, 3.3));
  });

  it("wingAngle trong [-1.1, 1.1] và đổi dấu ≥ 2 lần mỗi giây", () => {
    for (const start of [0, 2.7, 11.3]) {
      let signChanges = 0;
      let previous = Math.sign(phoenixPose(PATH_A, start).wingAngle);
      for (let step = 1; step <= 240; step++) {
        const { wingAngle } = phoenixPose(PATH_A, start + step / 240);
        expect(Math.abs(wingAngle)).toBeLessThanOrEqual(WING_LIMIT);
        if (Math.sign(wingAngle) !== previous) signChanges++;
        previous = Math.sign(wingAngle);
      }
      expect(signChanges).toBeGreaterThanOrEqual(2);
    }
  });

  it("heading lệch < 0,2 rad so với hướng vi phân số của position", () => {
    const delta = 0.01;
    for (let t = 0; t < 30; t += 0.37) {
      const before = flightPoint(PATH_A, t - delta);
      const after = flightPoint(PATH_A, t + delta);
      const numeric = Math.atan2(after[0] - before[0], after[2] - before[2]);
      expect(angleGap(phoenixPose(PATH_A, t).heading, numeric)).toBeLessThan(0.2);
    }
  });
});

describe("blendHeading", () => {
  it("trộn quanh ±π không ra 0", () => {
    const blended = blendHeading([
      { heading: Math.PI - 0.1, weight: 0.5 },
      { heading: -Math.PI + 0.1, weight: 0.5 },
    ]);
    expect(Math.abs(blended)).toBeGreaterThan(Math.PI - 0.01);
  });

  it("trộn vector hướng, không trộn góc", () => {
    const blended = blendHeading([
      { heading: 0, weight: 0.25 },
      { heading: Math.PI / 2, weight: 0.75 },
    ]);
    expect(blended).toBeCloseTo(Math.atan2(0.75, 0.25), 12);
  });
});

describe("createPhoenix", () => {
  it("vệt đuôi: điểm 0 trùng position, điểm cuối là phoenixPose lùi (n-1) bước", () => {
    const phoenix = createPhoenix({ path: PATH_A });
    phoenix.update(9);
    const count = trailPointCount(phoenix.object);
    expect(count).toBe(PHOENIX_TRAIL);
    expect(distance(trailPoint(phoenix.object, 0), phoenixPose(PATH_A, 9).position)).toBeLessThan(FLOAT32_TOLERANCE);
    const last = phoenixPose(PATH_A, 9 - (count - 1) * TRAIL_STEP_SEC).position;
    expect(distance(trailPoint(phoenix.object, count - 1), last)).toBeLessThan(FLOAT32_TOLERANCE);
    phoenix.dispose();
  });

  it("số điểm vệt theo actorDetail: 64 ở 1, 32 ở 0,5", () => {
    const phoenix = createPhoenix({ path: PATH_A });
    phoenix.update(9);
    expect(trailPointCount(phoenix.object)).toBe(64);
    phoenix.setQuality({ ...FILM_QUALITY, actorDetail: 0.5 });
    phoenix.update(9);
    expect(trailPointCount(phoenix.object)).toBe(32);
    phoenix.dispose();
  });

  it("vệt không lưu lịch sử: nhảy thời gian cho cùng kết quả như dựng mới", () => {
    const walked = createPhoenix({ path: PATH_A });
    walked.update(3);
    walked.update(3.5);
    walked.update(9);
    const fresh = createPhoenix({ path: PATH_A });
    fresh.update(9);
    expect(Array.from(trailMesh(walked.object).geometry.getAttribute("position").array)).toEqual(
      Array.from(trailMesh(fresh.object).geometry.getAttribute("position").array),
    );
    walked.dispose();
    fresh.dispose();
  });

  it("headPosition là vị trí phượng trên đường bay", () => {
    const phoenix = createPhoenix({ path: PATH_A });
    phoenix.update(5);
    expect(distance(phoenix.headPosition(), flightPoint(PATH_A, 5))).toBeLessThan(1e-9);
    phoenix.dispose();
  });

  it("đổi đường: liên tục rồi hội tụ về đường mới", () => {
    const phoenix = createPhoenix({ path: PATH_A });
    phoenix.update(10);
    const before = phoenix.headPosition();
    phoenix.setPath(PATH_B, 1.2);
    phoenix.update(10);
    expect(distance(before, phoenix.headPosition())).toBeLessThan(1e-6);
    phoenix.update(10 + FRAME_SEC);
    expect(distance(before, phoenix.headPosition())).toBeLessThan((2 * MAX_SPEED) / 60);
    phoenix.update(12);
    expect(distance(phoenix.headPosition(), flightPoint(PATH_B, 12))).toBeLessThan(1e-6);
    phoenix.dispose();
  });

  it("setPath liên tiếp quá MAX: vị trí không nhảy", () => {
    const phoenix = createPhoenix({ path: PATH_A });
    let tSec = 10;
    phoenix.update(tSec);
    for (const next of [PATH_B, PATH_C, PATH_D, PATH_E]) {
      const before = phoenix.headPosition();
      phoenix.setPath(next, 1.2);
      phoenix.update(tSec);
      expect(distance(before, phoenix.headPosition())).toBeLessThan(1e-6);
      phoenix.update(tSec + FRAME_SEC);
      expect(distance(before, phoenix.headPosition())).toBeLessThan((2 * MAX_SPEED) / 60);
      tSec += 0.2;
      phoenix.update(tSec);
    }
    phoenix.dispose();
  });

  it("đổi đường giữa blend: vị trí không nhảy, mọi số hữu hạn", () => {
    const phoenix = createPhoenix({ path: PATH_A });
    phoenix.setPath(PATH_B, 1.2);
    phoenix.update(10);
    phoenix.update(10.6);
    const before = phoenix.headPosition();
    phoenix.setPath(PATH_C, 1.2);
    phoenix.update(10.6);
    expect(distance(before, phoenix.headPosition())).toBeLessThan(1e-6);
    phoenix.update(10.6 + FRAME_SEC);
    expect(distance(before, phoenix.headPosition())).toBeLessThan((2 * MAX_SPEED) / 60);
    const trail = trailMesh(phoenix.object).geometry.getAttribute("position").array;
    expect(Array.from(trail).every(Number.isFinite)).toBe(true);
    phoenix.dispose();
  });

  it("dispose giải phóng mỗi geometry/material/texture đúng 1 lần", () => {
    const phoenix = createPhoenix({ path: PATH_A });
    const disposables = new Set<{ dispose(): void }>();
    phoenix.object.traverse((node) => {
      const mesh = node as { geometry?: BufferGeometry; material?: Material | Material[] };
      if (mesh.geometry) disposables.add(mesh.geometry);
      const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
      for (const material of materials) {
        disposables.add(material);
        const uniforms = (material as { uniforms?: Record<string, { value: unknown }> }).uniforms ?? {};
        for (const uniform of Object.values(uniforms)) {
          if ((uniform.value as Texture | null)?.isTexture) disposables.add(uniform.value as Texture);
        }
      }
    });
    const spies = [...disposables].map((item) => vi.spyOn(item, "dispose"));
    expect(spies.length).toBeGreaterThan(0);
    phoenix.dispose();
    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe("createPhoenix — hỗn hợp đường và cấp phát", () => {
  it("PathMix nhiều phần tử: position là tổng có trọng số, heading qua blendHeading", () => {
    const phoenix = createPhoenix({ path: PATH_A });
    const mirror = createPathTrack(PATH_A);
    phoenix.update(10);
    mirror.sample(10);
    phoenix.setPath(PATH_B, 1.2);
    mirror.set(PATH_B, 1.2);
    phoenix.update(10.6);
    mirror.sample(10.6);
    phoenix.update(11);
    const mix = mirror.sample(11);
    expect(mix.length).toBeGreaterThan(1);
    const leaves = mix.map((entry) => ({ path: (entry as { path: FlightPath }).path, weight: entry.weight }));
    const expected: Vec3 = [0, 0, 0];
    for (const leaf of leaves) {
      const point = flightPoint(leaf.path, 11);
      for (let axis = 0; axis < 3; axis++) expected[axis] += point[axis] * leaf.weight;
    }
    expect(distance(phoenix.headPosition(), expected)).toBeLessThan(1e-9);
    const heading = blendHeading(leaves.map((leaf) => ({ heading: phoenixPose(leaf.path, 11).heading, weight: leaf.weight })));
    expect(angleGap(phoenix.object.getObjectByName("phoenix-body")!.rotation.y, heading)).toBeLessThan(1e-9);
    phoenix.dispose();
  });

  it("update không cấp phát mảng mới (push) qua 100 khung, kể cả khi đang trộn đường", () => {
    const phoenix = createPhoenix({ path: PATH_A });
    phoenix.update(10);
    phoenix.setPath(PATH_B, 5);
    for (const next of [PATH_C, PATH_D]) {
      phoenix.update(10.1);
      phoenix.setPath(next, 5);
    }
    for (let frame = 0; frame < 30; frame++) phoenix.update(10.2 + frame * FRAME_SEC);
    const originalPush = Array.prototype.push;
    let calls = 0;
    Array.prototype.push = function (this: unknown[], ...items: unknown[]) {
      calls++;
      return originalPush.apply(this, items);
    };
    try {
      for (let frame = 0; frame < 100; frame++) phoenix.update(11 + frame * FRAME_SEC);
    } finally {
      Array.prototype.push = originalPush;
    }
    expect(calls).toBe(0);
    phoenix.dispose();
  });

  it("trailLength sai (không nguyên hoặc < 2) ném lỗi rõ", () => {
    expect(() => createPhoenix({ path: PATH_A, trailLength: 1 })).toThrow(/trailLength/);
    expect(() => createPhoenix({ path: PATH_A, trailLength: 2.5 })).toThrow(/trailLength/);
    expect(() => makeTrailGeometry(1)).toThrow(/capacity/);
  });
});
