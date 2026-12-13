import { Box3, Matrix4, PerspectiveCamera, Vector3, type Group, type InstancedMesh, type Mesh } from "three";
import { describe, expect, it } from "vitest";
import { FILM_QUALITY } from "@/lib/scene3d/xianxia/quality";
import { createThuCacRealm } from "@/lib/scene3d/xianxia/realms/thu-cac";
import { CLOUD_SEA_Y, THU_CAC_BRIDGES, THU_CAC_ISLANDS } from "@/lib/scene3d/xianxia/realms/thu-cac-layout";
import { describeRealmConformance } from "@/lib/scene3d/xianxia/realms/realm-conformance.test-util";
import { isShared } from "@/lib/scene3d/xianxia/realms/shared-assets";

const SEED = 5;
const ASPECT = 16 / 9;
const PAVILION_NDC_X = { min: 0.2, max: 0.45 };
const PAVILION_NDC_Y = { min: -0.5, max: 0.4 };
const MIN_WATERFALLS = 3;
const WATERFALL_FOOT_MARGIN = 2;
const WATERFALL_TOP_TOLERANCE = 1.5;
const BRIDGE_END_TOLERANCE = 1;
const ISLAND_CAP_HEIGHT = 0.8;
const CLOUD_LAYERS = 3;
const HALF_DENSITY = 0.5;

describeRealmConformance({
  id: "thu-cac",
  create: (seed) => createThuCacRealm({ seed }),
  budget: { calls: 110, triangles: 240_000 },
  webObstacles: ["library-pavilion"],
});

function stationCamera(realm = createThuCacRealm({ seed: SEED })): PerspectiveCamera {
  const station = realm.stationFor("thu-cac");
  const camera = new PerspectiveCamera(station.fov, ASPECT, 0.1, 2000);
  camera.position.set(...station.position);
  camera.lookAt(...station.target);
  camera.updateMatrixWorld(true);
  return camera;
}

function groupNamed(realm: ReturnType<typeof createThuCacRealm>, name: string): Group {
  const found = realm.scene.getObjectByName(name);
  if (!found) throw new Error(`Thiếu nhóm "${name}"`);
  return found as Group;
}

describe("bố cục trạm thu-cac", () => {
  it("tâm library-pavilion lệch phải 0,2–0,45 và nằm trong dải dọc [-0,5; 0,4]", () => {
    const realm = createThuCacRealm({ seed: SEED });
    const center = new Box3().setFromObject(groupNamed(realm, "library-pavilion")).getCenter(new Vector3()).project(stationCamera(realm));
    expect(Math.abs(center.x)).toBeGreaterThanOrEqual(PAVILION_NDC_X.min);
    expect(Math.abs(center.x)).toBeLessThanOrEqual(PAVILION_NDC_X.max);
    expect(center.y).toBeGreaterThanOrEqual(PAVILION_NDC_Y.min);
    expect(center.y).toBeLessThanOrEqual(PAVILION_NDC_Y.max);
  });

  it("trăng nằm trong khung", () => {
    const realm = createThuCacRealm({ seed: SEED });
    const moon = realm.scene.getObjectByName("moon");
    expect(moon).toBeDefined();
    const ndc = moon!.getWorldPosition(new Vector3()).project(stationCamera(realm));
    expect(Math.abs(ndc.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(ndc.y)).toBeLessThanOrEqual(1);
  });
});

describe("thác và cầu", () => {
  it(`có ≥ ${MIN_WATERFALLS} thác, mỗi thác có đáy ≤ CLOUD_SEA_Y + ${WATERFALL_FOOT_MARGIN} và đỉnh ở mép một đảo`, () => {
    const realm = createThuCacRealm({ seed: SEED });
    const falls: Group[] = [];
    realm.scene.traverse((node) => {
      if (node.name === "waterfall") falls.push(node as Group);
    });
    expect(falls.length).toBeGreaterThanOrEqual(MIN_WATERFALLS);
    for (const fall of falls) {
      const box = new Box3().setFromObject(fall);
      expect(box.min.y).toBeLessThanOrEqual(CLOUD_SEA_Y + WATERFALL_FOOT_MARGIN);
      const anchor = THU_CAC_ISLANDS.find((island) => Math.abs(box.max.y - island.at[1]) <= WATERFALL_TOP_TOLERANCE && Math.hypot(fall.position.x - island.at[0], fall.position.z - island.at[2]) <= island.radius);
      expect(anchor).toBeDefined();
    }
  });

  it("mỗi cầu nối đúng hai đảo khác nhau, đầu mút cách mặt đảo ≤ 1", () => {
    expect(THU_CAC_BRIDGES.length).toBeGreaterThanOrEqual(1);
    const islandOf = (end: readonly number[]): number =>
      THU_CAC_ISLANDS.findIndex((island) => {
        const rho = Math.hypot(end[0] - island.at[0], end[2] - island.at[2]) / island.radius;
        if (rho > 1) return false;
        return Math.abs(end[1] - (island.at[1] + ISLAND_CAP_HEIGHT * Math.sqrt(1 - rho * rho))) <= BRIDGE_END_TOLERANCE;
      });
    for (const bridge of THU_CAC_BRIDGES) {
      const first = islandOf(bridge.from);
      const second = islandOf(bridge.to);
      expect(first).toBeGreaterThanOrEqual(0);
      expect(second).toBeGreaterThanOrEqual(0);
      expect(first).not.toBe(second);
    }
  });

  it("cầu gộp thành một mesh có tên thu-cac-bridges", () => {
    const bridges = createThuCacRealm({ seed: SEED }).scene.getObjectByName("thu-cac-bridges") as Mesh;
    expect(bridges.isMesh).toBe(true);
  });
});

describe("biển mây và hạ tầng của cõi", () => {
  it("nhóm cloud-sea có 3 lớp, lớp trên cùng mỏng đi khi mật độ 0,5", () => {
    const realm = createThuCacRealm({ seed: SEED });
    const sea = groupNamed(realm, "cloud-sea");
    expect(sea.children).toHaveLength(CLOUD_LAYERS);
    realm.setQuality({ ...FILM_QUALITY, particleDensity: HALF_DENSITY });
    expect(sea.children.filter((layer) => layer.visible)).toHaveLength(2);
  });

  it("update(t) đặt uTime của biển mây bằng t", () => {
    const realm = createThuCacRealm({ seed: SEED });
    realm.update(4.5);
    const layer = groupNamed(realm, "cloud-sea").children[0] as Mesh;
    expect((layer.material as unknown as { uniforms: { uTime: { value: number } } }).uniforms.uTime.value).toBe(4.5);
  });

  it("thân đảo và nhóm thư các dùng chung geometry giữa các lần dựng; seed khác cho đảo khác", () => {
    const first = createThuCacRealm({ seed: SEED });
    const second = createThuCacRealm({ seed: SEED });
    const other = createThuCacRealm({ seed: SEED + 1 });
    const bodyOf = (realm: typeof first): Mesh => realm.scene.getObjectByName("sky-island") as Mesh;
    expect(bodyOf(second).geometry).toBe(bodyOf(first).geometry);
    expect(isShared(bodyOf(first).geometry)).toBe(true);
    expect(bodyOf(other).geometry).not.toBe(bodyOf(first).geometry);
    const roofOf = (realm: typeof first): Mesh => groupNamed(realm, "library-pavilion").getObjectByName("roofs") as Mesh;
    expect(roofOf(second).geometry).toBe(roofOf(first).geometry);
  });

  it("đèn lồng và cửa sổ thư các là InstancedMesh phát sáng", () => {
    const pavilion = groupNamed(createThuCacRealm({ seed: SEED }), "library-pavilion");
    for (const name of ["windows", "lanterns"]) {
      const layer = pavilion.getObjectByName(name) as InstancedMesh;
      expect(layer.isInstancedMesh).toBe(true);
      expect(layer.count).toBeGreaterThan(0);
      expect(layer.matrixWorld).toBeInstanceOf(Matrix4);
    }
  });

  it("khí quyển có cuộn giấy và ánh chữ; update(t) đặt uTime của ánh chữ", () => {
    const realm = createThuCacRealm({ seed: SEED });
    realm.update(3.25);
    for (const name of ["scrolls", "glyphs"]) expect((realm.scene.getObjectByName(name) as InstancedMesh).isInstancedMesh).toBe(true);
    const glyphs = realm.scene.getObjectByName("glyphs") as InstancedMesh;
    expect((glyphs.material as unknown as { uniforms: { uTime: { value: number } } }).uniforms.uTime.value).toBe(3.25);
  });
});
