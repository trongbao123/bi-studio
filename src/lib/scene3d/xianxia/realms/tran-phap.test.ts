import { PerspectiveCamera, Vector3, type InstancedMesh, type Mesh, type Points, type ShaderMaterial } from "three";
import { describe, expect, it, vi } from "vitest";
import { FORMATION_RINGS, formationAngle } from "@/lib/scene3d/xianxia/realms/formation";
import { describeRealmConformance } from "@/lib/scene3d/xianxia/realms/realm-conformance.test-util";
import { getRuneAtlas } from "@/lib/scene3d/xianxia/realms/rune-atlas";
import { isShared, releaseSharedAssets, resetSharedAssetsForTest, retainSharedAssets } from "@/lib/scene3d/xianxia/realms/shared-assets";
import { createTranPhapRealm } from "@/lib/scene3d/xianxia/realms/tran-phap";
import { TRAN_PHAP_CENTER, TRAN_PHAP_LOOK, TRAN_PHAP_SKY_PALETTE } from "@/lib/scene3d/xianxia/realms/tran-phap-layout";
import { NEBULA_SKY_FRAGMENT } from "@/lib/scene3d/xianxia/shaders/formation.glsl";

const SEED = 5;
const ASPECT = 16 / 9;
const CENTER_NDC_X_MAX = 0.3;
const CENTER_NDC_Y = { min: -0.7, max: -0.1 };
const PURPLE_RATIO = 1.2;
const ANGLE_TOLERANCE = 1e-9;
const MIN_STARS = 1000;

describeRealmConformance({
  id: "tran-phap",
  create: (seed) => createTranPhapRealm({ seed }),
  budget: { calls: 50, triangles: 80_000 },
  webObstacles: ["formation"],
});

function stationCamera(realm = createTranPhapRealm({ seed: SEED })): PerspectiveCamera {
  const station = realm.stationFor("tran-phap");
  const camera = new PerspectiveCamera(station.fov, ASPECT, 0.1, 2000);
  camera.position.set(...station.position);
  camera.lookAt(...station.target);
  camera.updateMatrixWorld(true);
  return camera;
}

function isPurple([red, green, blue]: readonly number[]): boolean {
  return Math.min(red, blue) > green * PURPLE_RATIO;
}

describe("bố cục trạm tran-phap", () => {
  it("tâm trận lệch giữa |NDC x| ≤ 0,3 và nằm nửa dưới khung (NDC y ∈ [-0,7; -0,1])", () => {
    const ndc = new Vector3(...TRAN_PHAP_CENTER).project(stationCamera());
    expect(Math.abs(ndc.x)).toBeLessThanOrEqual(CENTER_NDC_X_MAX);
    expect(ndc.y).toBeGreaterThanOrEqual(CENTER_NDC_Y.min);
    expect(ndc.y).toBeLessThanOrEqual(CENTER_NDC_Y.max);
  });

  it("vòng ngoài cùng nằm trọn trong khung ngang", () => {
    const camera = stationCamera();
    const outer = FORMATION_RINGS[FORMATION_RINGS.length - 1];
    const reach = outer.radius + outer.width / 2;
    for (const [dx, dz] of [[reach, 0], [-reach, 0], [0, reach], [0, -reach]]) {
      const ndc = new Vector3(TRAN_PHAP_CENTER[0] + dx, TRAN_PHAP_CENTER[1], TRAN_PHAP_CENTER[2] + dz).project(camera);
      expect(Math.abs(ndc.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(ndc.y)).toBeLessThanOrEqual(1);
    }
  });
});

describe("trận pháp trong cõi", () => {
  it("update(t): góc xoay vòng k = formationAngle(ring_k, t) (±1e-9)", () => {
    const realm = createTranPhapRealm({ seed: SEED });
    for (const tSec of [0, 5.5, 40]) {
      realm.update(tSec);
      FORMATION_RINGS.forEach((ring, index) => {
        const mesh = realm.scene.getObjectByName(`formation-ring-${index}`) as Mesh;
        expect(Math.abs(mesh.rotation.y - formationAngle(ring, tSec))).toBeLessThan(ANGLE_TOLERANCE);
      });
    }
  });

  it("có bệ đá, nền sao nhiều sao, cột sáng và ấn phù văn", () => {
    const { scene } = createTranPhapRealm({ seed: SEED });
    expect(scene.getObjectByName("platform")).toBeDefined();
    const stars = scene.getObjectByName("stars") as Points;
    expect(stars.geometry.getAttribute("position").count).toBeGreaterThanOrEqual(MIN_STARS);
    expect((scene.getObjectByName("formation-pillars") as InstancedMesh).isInstancedMesh).toBe(true);
    expect((scene.getObjectByName("sigils") as InstancedMesh).isInstancedMesh).toBe(true);
  });

  it("vòm trời dùng shader tinh vân với bảng màu của cõi", () => {
    const sky = createTranPhapRealm({ seed: SEED }).scene.getObjectByName("sky") as Mesh;
    const material = sky.material as ShaderMaterial;
    expect(material.fragmentShader).toBe(NEBULA_SKY_FRAGMENT);
    expect(material.uniforms.uZenith).toBeDefined();
  });

  it("dispose cõi không dispose atlas phù văn dùng chung", () => {
    resetSharedAssetsForTest();
    retainSharedAssets();
    const atlas = getRuneAtlas();
    const spy = vi.spyOn(atlas, "dispose");
    createTranPhapRealm({ seed: SEED }).dispose();
    expect(isShared(atlas)).toBe(true);
    expect(spy).not.toHaveBeenCalled();
    releaseSharedAssets();
    resetSharedAssetsForTest();
  });
});

describe("tông vàng–lam/chàm, không tím", () => {
  it("bảng màu trời, màu mây chuyển cảnh và màu từng vòng không có nấc nào ngả tím", () => {
    const steps = [...Object.values(TRAN_PHAP_SKY_PALETTE), TRAN_PHAP_LOOK.veil, TRAN_PHAP_LOOK.veilRim, ...FORMATION_RINGS.map((ring) => ring.color)];
    for (const step of steps) expect(isPurple(step), `[${step.join(", ")}]`).toBe(false);
  });
});
