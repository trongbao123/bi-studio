import { Box3, Color, PerspectiveCamera, Vector3, type Group, type InstancedMesh, type Mesh, type ShaderMaterial } from "three";
import { describe, expect, it } from "vitest";
import { flightPoint } from "@/lib/scene3d/xianxia/flight-path";
import { createBienMayRealm } from "@/lib/scene3d/xianxia/realms/bien-may";
import {
  BIEN_MAY_CLOUD_SEA,
  BIEN_MAY_LOOK,
  BIEN_MAY_PEAK,
  BIEN_MAY_PEAK_AT,
  BIEN_MAY_PHOENIX_PATH,
  BIEN_MAY_RAY_STYLE,
  BIEN_MAY_SKY_PALETTE,
  BIEN_MAY_SUN_DIRECTION,
} from "@/lib/scene3d/xianxia/realms/bien-may-layout";
import { peakHeight } from "@/lib/scene3d/xianxia/realms/peak";
import { describeRealmConformance } from "@/lib/scene3d/xianxia/realms/realm-conformance.test-util";
import { glslVec3 } from "@/lib/scene3d/xianxia/shaders/sky-palette";
import { DAWN_SKY_FRAGMENT } from "@/lib/scene3d/xianxia/shaders/dawn-sky.glsl";

const SEED = 5;
const ASPECT = 16 / 9;
const PEAK_NDC_X = { min: 0.2, max: 0.5 };
const SUN_DISTANCE = 400;
const PEAK_CLOUD_RATIO = 0.6;
const PHOENIX_SAMPLES = 480;
const PHOENIX_STEP_SEC = 0.25;
const RING_BAND = { min: 0.8, max: 1.2 };
const CLEARANCE_ABOVE_PEAK = 2;
const PURPLE_RATIO = 1.2;
const DUST_MAX_COUNT = 200;

describeRealmConformance({
  id: "bien-may",
  create: (seed) => createBienMayRealm({ seed }),
  budget: { calls: 60, triangles: 160_000 },
  webObstacles: ["peak"],
});

function stationCamera(realm = createBienMayRealm({ seed: SEED })): PerspectiveCamera {
  const station = realm.stationFor("bien-may");
  const camera = new PerspectiveCamera(station.fov, ASPECT, 0.1, 2000);
  camera.position.set(...station.position);
  camera.lookAt(...station.target);
  camera.updateMatrixWorld(true);
  return camera;
}

function isPurple([red, green, blue]: readonly number[]): boolean {
  return Math.min(red, blue) > green * PURPLE_RATIO;
}

describe("bố cục trạm bien-may", () => {
  it("tâm peak lệch phải 0,2–0,5", () => {
    const realm = createBienMayRealm({ seed: SEED });
    const center = new Box3().setFromObject(realm.scene.getObjectByName("peak") as Group).getCenter(new Vector3()).project(stationCamera(realm));
    expect(Math.abs(center.x)).toBeGreaterThanOrEqual(PEAK_NDC_X.min);
    expect(Math.abs(center.x)).toBeLessThanOrEqual(PEAK_NDC_X.max);
  });

  it("mặt trời nằm trong khung", () => {
    const camera = stationCamera();
    const sun = camera.position.clone().addScaledVector(new Vector3(...BIEN_MAY_SUN_DIRECTION), SUN_DISTANCE).project(camera);
    expect(sun.z).toBeLessThan(1);
    expect(Math.abs(sun.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(sun.y)).toBeLessThanOrEqual(1);
  });

  it("biển mây thấp hơn camera và thấp hơn 60% chiều cao đỉnh", () => {
    const realm = createBienMayRealm({ seed: SEED });
    const cameraY = realm.stationFor("bien-may").position[1];
    const layers = (realm.scene.getObjectByName("cloud-sea") as Group).children;
    expect(layers.length).toBe(BIEN_MAY_CLOUD_SEA.layers);
    const topY = Math.max(...layers.map((layer) => layer.position.y));
    expect(topY).toBeLessThan(cameraY);
    expect(topY).toBeLessThan(BIEN_MAY_PEAK_AT[1] + PEAK_CLOUD_RATIO * BIEN_MAY_PEAK.height);
  });
});

describe("phượng vòng quanh đỉnh", () => {
  const samples = Array.from({ length: PHOENIX_SAMPLES }, (_, index) => flightPoint(BIEN_MAY_PHOENIX_PATH, index * PHOENIX_STEP_SEC));

  it("cách trục đỉnh 0,8R–1,2R theo phương ngang", () => {
    for (const [x, , z] of samples) {
      const distance = Math.hypot(x - BIEN_MAY_PEAK_AT[0], z - BIEN_MAY_PEAK_AT[2]);
      expect(distance).toBeGreaterThanOrEqual(RING_BAND.min * BIEN_MAY_PEAK.radius);
      expect(distance).toBeLessThanOrEqual(RING_BAND.max * BIEN_MAY_PEAK.radius);
    }
  });

  it("luôn cao hơn sườn núi dưới nó ít nhất 2 đơn vị", () => {
    for (const [x, y, z] of samples) {
      expect(peakHeight(BIEN_MAY_PEAK, x - BIEN_MAY_PEAK_AT[0], z - BIEN_MAY_PEAK_AT[2]) + BIEN_MAY_PEAK_AT[1]).toBeLessThan(y - CLEARANCE_ABOVE_PEAK);
    }
  });
});

describe("bình minh cam–hồng đào–vàng, không tím", () => {
  it("bảng màu trời, biển mây và veil không có nấc nào ngả tím", () => {
    const steps = [...Object.values(BIEN_MAY_SKY_PALETTE), BIEN_MAY_CLOUD_SEA.top, BIEN_MAY_CLOUD_SEA.bottom, BIEN_MAY_CLOUD_SEA.rim, BIEN_MAY_CLOUD_SEA.haze, BIEN_MAY_LOOK.veil, BIEN_MAY_LOOK.veilRim];
    for (const step of steps) expect(isPurple(step), `[${step.join(", ")}]`).toBe(false);
  });

  it("vòm trời dùng shader bình minh với đúng bảng màu và hướng mặt trời", () => {
    const sky = createBienMayRealm({ seed: SEED }).scene.getObjectByName("sky") as Mesh;
    const material = sky.material as ShaderMaterial;
    expect(material.fragmentShader).toBe(DAWN_SKY_FRAGMENT);
    expect((material.uniforms.uHorizon.value as Color).g).toBeCloseTo(BIEN_MAY_SKY_PALETTE.horizon[1], 5);
    expect((material.uniforms.uSunDir.value as Vector3).x).toBeCloseTo(BIEN_MAY_SUN_DIRECTION[0], 5);
  });

  it("tia nắng dùng kiểu vàng hồng (shader khác tia trăng mặc định)", () => {
    const realm = createBienMayRealm({ seed: SEED });
    const rays = realm.scene.getObjectByName("moon-rays") as Mesh;
    expect(rays).toBeDefined();
    expect((rays.material as ShaderMaterial).fragmentShader).toContain(glslVec3(BIEN_MAY_RAY_STYLE.color));
  });
});

describe("hạ tầng của cõi", () => {
  it("update(t) đặt uTime của biển mây bằng t", () => {
    const realm = createBienMayRealm({ seed: SEED });
    realm.update(4.5);
    const layer = (realm.scene.getObjectByName("cloud-sea") as Group).children[0] as Mesh;
    expect((layer.material as unknown as { uniforms: { uTime: { value: number } } }).uniforms.uTime.value).toBe(4.5);
  });

  it("bụi nắng là InstancedMesh thưa (≤ 200 hạt)", () => {
    const dust = createBienMayRealm({ seed: SEED }).scene.getObjectByName("dawn-dust") as InstancedMesh;
    expect(dust.isInstancedMesh).toBe(true);
    expect(dust.count).toBeGreaterThan(0);
    expect(dust.count).toBeLessThanOrEqual(DUST_MAX_COUNT);
  });

  it("dãy núi xa có ít nhất 3 lớp", () => {
    let rings = 0;
    createBienMayRealm({ seed: SEED }).scene.traverse((node) => {
      if (node.name === "mountains") rings += 1;
    });
    expect(rings).toBeGreaterThanOrEqual(3);
  });
});
