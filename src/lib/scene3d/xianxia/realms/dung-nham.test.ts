import { MathUtils, Mesh, PerspectiveCamera, Vector3, type InstancedMesh, type ShaderMaterial } from "three";
import { describe, expect, it } from "vitest";
import { createDungNhamRealm } from "@/lib/scene3d/xianxia/realms/dung-nham";
import { DUNG_NHAM_LOOK, DUNG_NHAM_STATION } from "@/lib/scene3d/xianxia/realms/dung-nham-layout";
import { describeRealmConformance } from "@/lib/scene3d/xianxia/realms/realm-conformance.test-util";

const SEED = 5;
const ASPECT = 16 / 9;
const MIN_PITCH_DEG = 35;
const GRID = 9;
const MIN_HIT_SHARE = 0.7;
const PURPLE_RATIO = 1.2;
const MIN_BASALT = 20;

describeRealmConformance({
  id: "dung-nham",
  create: (seed) => createDungNhamRealm({ seed }),
  budget: { calls: 50, triangles: 120_000 },
  webObstacles: ["basalt"],
});

function stationCamera(): PerspectiveCamera {
  const camera = new PerspectiveCamera(DUNG_NHAM_STATION.fov, ASPECT, 0.1, 3000);
  camera.position.set(...DUNG_NHAM_STATION.position);
  camera.lookAt(...DUNG_NHAM_STATION.target);
  camera.updateMatrixWorld(true);
  return camera;
}

function isPurple([red, green, blue]: readonly number[]): boolean {
  return Math.min(red, blue) > green * PURPLE_RATIO;
}

describe("bố cục trạm dung-nham", () => {
  it("camera chúc xuống ≥ 35° so với phương ngang", () => {
    const [px, py, pz] = DUNG_NHAM_STATION.position;
    const [tx, ty, tz] = DUNG_NHAM_STATION.target;
    const pitch = MathUtils.radToDeg(Math.atan2(py - ty, Math.hypot(tx - px, tz - pz)));
    expect(pitch).toBeGreaterThanOrEqual(MIN_PITCH_DEG);
  });

  it("lưới 9×9 tia NDC cắt mặt dung nham (y = 0) trong phạm vi mesh ở ≥ 70% số tia", () => {
    const realm = createDungNhamRealm({ seed: SEED });
    const lava = realm.scene.getObjectByName("lava") as Mesh;
    lava.updateWorldMatrix(true, false);
    const camera = stationCamera();
    const extent = new Vector3();
    new Vector3().setFromMatrixScale(lava.matrixWorld);
    const half = (lava.geometry.boundingBox ?? (lava.geometry.computeBoundingBox(), lava.geometry.boundingBox))!.getSize(extent).x / 2;
    const origin = camera.position.clone();
    let hits = 0;
    for (let row = 0; row < GRID; row += 1) {
      for (let column = 0; column < GRID; column += 1) {
        const ndc = new Vector3((column / (GRID - 1)) * 2 - 1, (row / (GRID - 1)) * 2 - 1, 0.5).unproject(camera);
        const direction = ndc.sub(origin).normalize();
        if (direction.y >= 0) continue;
        const reach = -origin.y / direction.y;
        const hitX = origin.x + direction.x * reach;
        const hitZ = origin.z + direction.z * reach;
        const inside = Math.abs(hitX - lava.position.x) <= half && Math.abs(hitZ - lava.position.z) <= half;
        if (inside) hits += 1;
      }
    }
    expect(hits / (GRID * GRID)).toBeGreaterThanOrEqual(MIN_HIT_SHARE);
  });
});

describe("dung nham trong cõi", () => {
  it("update(t) đặt uTime của mặt dung nham bằng t", () => {
    const realm = createDungNhamRealm({ seed: SEED });
    const lava = realm.scene.getObjectByName("lava") as Mesh;
    for (const tSec of [0, 3.5, 41, 2]) {
      realm.update(tSec);
      expect((lava.material as ShaderMaterial).uniforms.uTime.value).toBe(tSec);
    }
  });

  it("có cột bazan instanced đủ nhiều và than hồng/khói", () => {
    const { scene } = createDungNhamRealm({ seed: SEED });
    const basalt = scene.getObjectByName("basalt") as InstancedMesh;
    expect(basalt.isInstancedMesh).toBe(true);
    expect(basalt.count).toBeGreaterThanOrEqual(MIN_BASALT);
    expect(scene.getObjectByName("embers")).toBeDefined();
    expect(scene.getObjectByName("smoke")).toBeDefined();
  });

  it("look có sóng nhiệt (haze > 0)", () => {
    expect(DUNG_NHAM_LOOK.haze).toBeGreaterThan(0);
    expect(createDungNhamRealm({ seed: SEED }).look.haze).toBeGreaterThan(0);
  });

  it("màu mây chuyển cảnh không ngả tím", () => {
    expect(isPurple(DUNG_NHAM_LOOK.veil)).toBe(false);
    expect(isPurple(DUNG_NHAM_LOOK.veilRim)).toBe(false);
  });
});
