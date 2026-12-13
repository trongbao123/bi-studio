import { Box3, PerspectiveCamera, Vector3, type InstancedMesh, type Mesh, type ShaderMaterial } from "three";
import { describe, expect, it } from "vitest";
import { flightPoint } from "@/lib/scene3d/xianxia/flight-path";
import { FILM_QUALITY } from "@/lib/scene3d/xianxia/quality";
import { createDayBienRealm } from "@/lib/scene3d/xianxia/realms/day-bien";
import { SEABED_Y, SURFACE_Y } from "@/lib/scene3d/xianxia/realms/day-bien-layout";
import { LIGHT_SHAFT_COUNT, lightShaftsVisible } from "@/lib/scene3d/xianxia/realms/day-bien-terrain";
import { describeRealmConformance } from "@/lib/scene3d/xianxia/realms/realm-conformance.test-util";

const SEED = 5;
const ASPECT = 16 / 9;
const STATION_BELOW_SURFACE_MARGIN = 4;
const PITCH_DEGREES = { min: 5, max: 25 };
const REEF_NDC_Y = { min: -0.85, max: -0.2 };
const FILM_PATH_SAMPLES = 480;
const SAMPLE_STEP_SEC = 0.25;
const FILM_PATH_MARGIN = { floor: 3, ceiling: 2 };
const REEF_DRAW_BUDGET = 8;
const INDICES_PER_SHAFT = 6;
const MIN_SHAFTS = 2;
const HALF_DENSITY = 0.5;
const LOW_DENSITY = 0.1;
const TIME_PROBE_SEC = 4.5;

describeRealmConformance({
  id: "day-bien",
  create: (seed) => createDayBienRealm({ seed }),
  budget: { calls: 90, triangles: 220_000 },
  webObstacles: ["reef-cliff"],
});

function stationCamera(realm = createDayBienRealm({ seed: SEED })): PerspectiveCamera {
  const station = realm.stationFor("day-bien");
  const camera = new PerspectiveCamera(station.fov, ASPECT, 0.1, 2000);
  camera.position.set(...station.position);
  camera.lookAt(...station.target);
  camera.updateMatrixWorld(true);
  return camera;
}

function meshNamed(realm: ReturnType<typeof createDayBienRealm>, name: string): Mesh {
  const found = realm.scene.getObjectByName(name);
  if (!found) throw new Error(`Thiếu mesh "${name}"`);
  return found as Mesh;
}

describe("bố cục trạm day-bien", () => {
  it("camera dưới mặt nước ít nhất 4 đơn vị và ngước lên 5°–25°", () => {
    const station = createDayBienRealm({ seed: SEED }).stationFor("day-bien");
    expect(station.position[1]).toBeLessThan(SURFACE_Y - STATION_BELOW_SURFACE_MARGIN);
    const rise = station.target[1] - station.position[1];
    const run = Math.hypot(station.target[0] - station.position[0], station.target[2] - station.position[2]);
    const pitch = (Math.atan2(rise, run) * 180) / Math.PI;
    expect(pitch).toBeGreaterThanOrEqual(PITCH_DEGREES.min);
    expect(pitch).toBeLessThanOrEqual(PITCH_DEGREES.max);
  });

  it("tâm nhóm reef nằm ở 1/3 dưới khung (NDC y trong [-0,85; -0,2])", () => {
    const realm = createDayBienRealm({ seed: SEED });
    const reef = realm.scene.getObjectByName("reef");
    expect(reef).toBeDefined();
    const center = new Box3().setFromObject(reef!).getCenter(new Vector3()).project(stationCamera(realm));
    expect(center.y).toBeGreaterThanOrEqual(REEF_NDC_Y.min);
    expect(center.y).toBeLessThanOrEqual(REEF_NDC_Y.max);
  });

  it("mặt nước nhìn từ dưới nằm ở SURFACE_Y và pháp tuyến hướng xuống", () => {
    const surface = meshNamed(createDayBienRealm({ seed: SEED }), "surface-below");
    expect(surface.position.y).toBe(SURFACE_Y);
    const normal = new Vector3(0, 0, 1).applyQuaternion(surface.quaternion);
    expect(normal.y).toBeLessThan(0);
  });

  it("rồng bay phim luôn trong [SEABED_Y + 3; SURFACE_Y − 2]", () => {
    const { dragon } = createDayBienRealm({ seed: SEED }).actorPathsFor("day-bien", "film");
    for (let index = 0; index < FILM_PATH_SAMPLES; index += 1) {
      const [, height] = flightPoint(dragon, index * SAMPLE_STEP_SEC);
      expect(height).toBeGreaterThanOrEqual(SEABED_Y + FILM_PATH_MARGIN.floor);
      expect(height).toBeLessThanOrEqual(SURFACE_Y - FILM_PATH_MARGIN.ceiling);
    }
  });
});

describe("cõi day-bien: nhóm reef, hoạt họa, tia sáng", () => {
  it("nhóm reef dùng ≤ 8 lệnh vẽ", () => {
    const reef = createDayBienRealm({ seed: SEED }).scene.getObjectByName("reef");
    let calls = 0;
    reef!.traverse((node) => {
      if ((node as Mesh).isMesh) calls += 1;
    });
    expect(calls).toBeGreaterThanOrEqual(1);
    expect(calls).toBeLessThanOrEqual(REEF_DRAW_BUDGET);
  });

  it("update(t) đặt uTime của rong, tia sáng và đáy bằng t", () => {
    const realm = createDayBienRealm({ seed: SEED });
    realm.update(TIME_PROBE_SEC);
    for (const name of ["seaweed", "light-shafts", "seabed"]) {
      expect((meshNamed(realm, name).material as ShaderMaterial).uniforms.uTime.value).toBe(TIME_PROBE_SEC);
    }
  });

  it("rong là lớp hạt instanced đủ SEAWEED_COUNT ở mật độ 1", () => {
    const seaweed = meshNamed(createDayBienRealm({ seed: SEED }), "seaweed") as InstancedMesh;
    expect(seaweed.isInstancedMesh).toBe(true);
    expect(seaweed.count).toBe(seaweed.userData.particleBase);
  });

  it("số tia sáng theo mật độ: 1 → tất cả, 0,5 → một nửa làm tròn, thấp → tối thiểu 2", () => {
    expect(lightShaftsVisible(1)).toBe(LIGHT_SHAFT_COUNT);
    expect(lightShaftsVisible(HALF_DENSITY)).toBe(Math.round(LIGHT_SHAFT_COUNT * HALF_DENSITY));
    expect(lightShaftsVisible(LOW_DENSITY)).toBe(MIN_SHAFTS);
    const realm = createDayBienRealm({ seed: SEED });
    const shafts = meshNamed(realm, "light-shafts");
    realm.setQuality({ ...FILM_QUALITY, particleDensity: HALF_DENSITY });
    expect(shafts.geometry.drawRange.count / INDICES_PER_SHAFT).toBe(lightShaftsVisible(HALF_DENSITY));
    realm.setQuality({ ...FILM_QUALITY, particleDensity: LOW_DENSITY });
    expect(shafts.geometry.drawRange.count / INDICES_PER_SHAFT).toBe(MIN_SHAFTS);
  });
});
