import { InstancedMesh, type BufferGeometry, type Material, type Object3D, type Texture } from "three";
import { describe, expect, it, vi } from "vitest";
import { createDragon, DRAGON_SEGMENTS } from "@/lib/scene3d/xianxia/dragon";
import { flightPoint, type FlightPath, type Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import { FILM_QUALITY } from "@/lib/scene3d/xianxia/quality";

const PATH_A: FlightPath = { center: [0, 0, 0], radius: [10, 3, 8], speed: 6, seed: 1 };
const PATH_B: FlightPath = { center: [4, 1, -3], radius: [8, 2, 12], speed: 5, seed: 2 };
const PATH_C: FlightPath = { center: [-5, 2, 2], radius: [12, 3, 9], speed: 7, seed: 3 };
const PATH_D: FlightPath = { center: [2, -1, 6], radius: [9, 2, 10], speed: 4, seed: 4 };
const PATH_E: FlightPath = { center: [0, 3, -6], radius: [11, 4, 7], speed: 6, seed: 5 };
const MAX_SPEED = 7;
const FRAME_SEC = 1 / 60;

function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function bodyOf(object: Object3D): InstancedMesh {
  return object.getObjectByName("dragon-body") as InstancedMesh;
}

function bodyLength(body: InstancedMesh): number {
  const matrix = body.instanceMatrix.array;
  let total = 0;
  for (let node = 0; node + 1 < body.count; node++) {
    const from = node * 16;
    const to = (node + 1) * 16;
    total += Math.hypot(matrix[from + 12] - matrix[to + 12], matrix[from + 13] - matrix[to + 13], matrix[from + 14] - matrix[to + 14]);
  }
  return total;
}

describe("createDragon", () => {
  it("số đốt hiển thị theo actorDetail, chiều dài thân giữ nguyên", () => {
    const dragon = createDragon({ path: PATH_A });
    dragon.update(10);
    const body = bodyOf(dragon.object);
    expect(body.count).toBe(DRAGON_SEGMENTS);
    const fullLength = bodyLength(body);
    dragon.setQuality({ ...FILM_QUALITY, actorDetail: 0.5 });
    dragon.update(10);
    expect(body.count).toBe(48);
    expect(Math.abs(bodyLength(body) / fullLength - 1)).toBeLessThan(0.05);
    dragon.dispose();
  });

  it("đổi đường: head liên tục và hội tụ về đường mới", () => {
    const dragon = createDragon({ path: PATH_A });
    dragon.update(10);
    const before = dragon.headPosition();
    dragon.setPath(PATH_B, 1.2);
    dragon.update(10);
    expect(distance(before, dragon.headPosition())).toBeLessThan(1e-6);
    dragon.update(10 + FRAME_SEC);
    expect(distance(before, dragon.headPosition())).toBeLessThan((2 * MAX_SPEED) / 60);
    dragon.update(12);
    expect(distance(dragon.headPosition(), flightPoint(PATH_B, 12))).toBeLessThan(1e-6);
    dragon.dispose();
  });

  it("setPath liên tiếp quá MAX: head không nhảy", () => {
    const dragon = createDragon({ path: PATH_A });
    let tSec = 10;
    dragon.update(tSec);
    for (const next of [PATH_B, PATH_C, PATH_D, PATH_E]) {
      const before = dragon.headPosition();
      dragon.setPath(next, 1.2);
      dragon.update(tSec);
      expect(distance(before, dragon.headPosition())).toBeLessThan(1e-6);
      dragon.update(tSec + FRAME_SEC);
      expect(distance(before, dragon.headPosition())).toBeLessThan((2 * MAX_SPEED) / 60);
      tSec += 0.2;
      dragon.update(tSec);
    }
    dragon.dispose();
  });

  it("đổi đường giữa blend: head không nhảy", () => {
    const dragon = createDragon({ path: PATH_A });
    dragon.setPath(PATH_B, 1.2);
    dragon.update(10);
    dragon.update(10.6);
    const before = dragon.headPosition();
    dragon.setPath(PATH_C, 1.2);
    dragon.update(10.6);
    expect(distance(before, dragon.headPosition())).toBeLessThan(1e-6);
    dragon.update(10.6 + FRAME_SEC);
    expect(distance(before, dragon.headPosition())).toBeLessThan((2 * MAX_SPEED) / 60);
    dragon.dispose();
  });

  it("dispose giải phóng mỗi geometry/material/texture đúng 1 lần", () => {
    const dragon = createDragon({ path: PATH_A });
    const disposables = new Set<{ dispose(): void }>();
    dragon.object.traverse((node) => {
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
    dragon.dispose();
    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
  });
});
