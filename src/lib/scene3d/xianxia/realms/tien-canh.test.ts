import { Box3, BoxGeometry, Mesh, MeshBasicMaterial, PerspectiveCamera, Vector3, type DirectionalLight, type InstancedMesh, type BufferGeometry, type Material, type ShaderMaterial, type Texture } from "three";
import { describe, expect, it, vi } from "vitest";
import type { CameraStation } from "@/lib/scene3d/xianxia/realms/realm-contract";
import { createTienCanhRealm, TIEN_CANH_STATIONS } from "@/lib/scene3d/xianxia/realms/tien-canh";
import { FILM_QUALITY, stillQuality } from "@/lib/scene3d/xianxia/quality";
import type { RealmId } from "@/lib/scene3d/xianxia/realm";
import { isShared } from "@/lib/scene3d/xianxia/realms/shared-assets";

const ASPECT = 16 / 9;
const WATER_NEAR_MARGIN = 3;
const MIN_STATION_GAP = 5;
const SIDE_BAND = { min: 0.2, max: 0.45 };
const VERTICAL_BAND = { min: -0.6, max: 0.4 };
const SEED = 5;
const DRAW_CALL_BUDGET = 125;
const TRIANGLE_BUDGET = 260_000;

function cameraAt(station: CameraStation): PerspectiveCamera {
  const camera = new PerspectiveCamera(station.fov, ASPECT, 0.1, 1000);
  camera.position.set(...station.position);
  camera.lookAt(...station.target);
  camera.updateMatrixWorld(true);
  return camera;
}

function pagodaBox(realm = createTienCanhRealm({ seed: SEED })): Box3 {
  const pagoda = realm.scene.getObjectByName("pagoda");
  if (!pagoda) throw new Error("Thiếu nhóm pagoda");
  return new Box3().setFromObject(pagoda);
}

function distance(a: readonly number[], b: readonly number[]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

describe("bố cục trạm tien-canh", () => {
  it("tâm tháp lệch khoảng 1/3 khung và nằm trong dải dọc", () => {
    const realm = createTienCanhRealm({ seed: SEED });
    const camera = cameraAt(realm.stationFor("tien-canh"));
    const center = pagodaBox(realm).getCenter(new Vector3()).project(camera);
    expect(Math.abs(center.x)).toBeGreaterThanOrEqual(SIDE_BAND.min);
    expect(Math.abs(center.x)).toBeLessThanOrEqual(SIDE_BAND.max);
    expect(center.y).toBeGreaterThanOrEqual(VERTICAL_BAND.min);
    expect(center.y).toBeLessThanOrEqual(VERTICAL_BAND.max);
  });

  it("trăng nằm trong khung và xa camera hơn tháp", () => {
    const realm = createTienCanhRealm({ seed: SEED });
    const station = realm.stationFor("tien-canh");
    const camera = cameraAt(station);
    const moon = realm.scene.getObjectByName("moon");
    expect(moon).toBeDefined();
    const moonPosition = moon!.getWorldPosition(new Vector3());
    const projected = moonPosition.clone().project(camera);
    expect(Math.abs(projected.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(projected.y)).toBeLessThanOrEqual(1);
    const pagodaCenter = pagodaBox(realm).getCenter(new Vector3());
    expect(distance(moonPosition.toArray(), station.position)).toBeGreaterThan(distance(pagodaCenter.toArray(), station.position));
  });
});

describe("các trạm camera", () => {
  const realm = createTienCanhRealm({ seed: SEED });
  const waterY = realm.scene.getObjectByName("water")!.position.y;

  it("day-bien sát mặt hồ", () => {
    expect(realm.stationFor("day-bien").position[1]).toBeLessThanOrEqual(waterY + WATER_NEAR_MARGIN);
  });

  it("thu-cac nhìn từ trên đỉnh tháp", () => {
    expect(realm.stationFor("thu-cac").position[1]).toBeGreaterThan(pagodaBox(realm).max.y);
  });

  it("các trạm đôi một cách nhau đủ xa", () => {
    const ids = Object.keys(TIEN_CANH_STATIONS) as RealmId[];
    expect(ids).toHaveLength(6);
    for (const first of ids) {
      for (const second of ids) {
        if (first < second) expect(distance(TIEN_CANH_STATIONS[first].position, TIEN_CANH_STATIONS[second].position)).toBeGreaterThanOrEqual(MIN_STATION_GAP);
      }
    }
  });

  it("stationFor trả bản sao, sửa kết quả không đổi bảng", () => {
    const copy = realm.stationFor("tien-canh");
    const original = TIEN_CANH_STATIONS["tien-canh"].position[0];
    copy.position[0] += 100;
    copy.target[1] += 100;
    expect(TIEN_CANH_STATIONS["tien-canh"].position[0]).toBe(original);
    expect(realm.stationFor("tien-canh").position[0]).toBe(original);
  });
});

describe("cõi Tiên cảnh", () => {
  it("scene.background đục (khác null)", () => {
    expect(createTienCanhRealm({ seed: SEED }).scene.background).not.toBeNull();
  });

  it("update tất định: cùng seed, cùng t thì uTime và ma trận nước như nhau", () => {
    const left = createTienCanhRealm({ seed: SEED });
    const right = createTienCanhRealm({ seed: SEED });
    left.update(3.7);
    right.update(3.7);
    const water = (realm: typeof left) => realm.scene.getObjectByName("water") as Mesh;
    const uTime = (realm: typeof left) => (water(realm).material as ShaderMaterial).uniforms.uTime.value as number;
    expect(uTime(left)).toBe(uTime(right));
    expect(uTime(left)).toBeCloseTo(3.7, 6);
    left.scene.updateMatrixWorld(true);
    right.scene.updateMatrixWorld(true);
    expect(water(left).matrixWorld.toArray()).toEqual(water(right).matrixWorld.toArray());
  });

  it("đường bay rồng và phượng hợp lệ và khác nhau", () => {
    const { dragon, phoenix } = createTienCanhRealm({ seed: SEED }).actorPathsFor("tien-canh", "film");
    expect(dragon.center).not.toEqual(phoenix.center);
    expect(Math.sign(dragon.speed)).not.toBe(Math.sign(phoenix.speed));
    for (const path of [dragon, phoenix]) expect([...path.center, ...path.radius, path.speed].every(Number.isFinite)).toBe(true);
  });

  it("setQuality đổi số quầng sáng hiện và độ sâu sóng nước theo particleDensity, không theo actorDetail", () => {
    const realm = createTienCanhRealm({ seed: SEED });
    const glow = realm.scene.getObjectByName("ambient-glow") as InstancedMesh;
    const total = glow.userData.total as number;
    const detail = () => ((realm.scene.getObjectByName("water") as Mesh).material as ShaderMaterial).uniforms.uDetail.value as number;
    realm.setQuality(FILM_QUALITY);
    expect(glow.count).toBe(total);
    expect(detail()).toBeCloseTo(1, 6);
    realm.setQuality({ ...FILM_QUALITY, actorDetail: 0.2, particleDensity: 0.5 });
    expect(glow.count).toBe(Math.round(total * 0.5));
    expect(detail()).toBeCloseTo(0.65, 6);
    realm.setQuality({ ...FILM_QUALITY, actorDetail: 0.2 });
    expect(detail()).toBeCloseTo(1, 6);
  });

  it("ảnh tĩnh vẽ một lần nên giữ chi tiết sóng đầy đủ dù mật độ hạt bị hạ", () => {
    const realm = createTienCanhRealm({ seed: SEED });
    const detail = () => ((realm.scene.getObjectByName("water") as Mesh).material as ShaderMaterial).uniforms.uDetail.value as number;
    realm.setQuality(stillQuality(FILM_QUALITY));
    expect(detail()).toBeCloseTo(1, 6);
    realm.setQuality(stillQuality({ ...FILM_QUALITY, particleDensity: 0.5 }));
    expect(detail()).toBeCloseTo(1, 6);
  });

  it("update và setQuality của cõi chuyển xuống khí quyển (cực quang, đèn lồng)", () => {
    const realm = createTienCanhRealm({ seed: SEED });
    const aurora = realm.scene.getObjectByName("aurora") as Mesh;
    const lanterns = realm.scene.getObjectByName("sky-lanterns") as InstancedMesh;
    realm.update(4.5);
    expect((aurora.material as ShaderMaterial).uniforms.uTime.value).toBe(4.5);
    realm.setQuality({ ...FILM_QUALITY, particleDensity: 0.25 });
    expect(lanterns.count).toBe(23);
  });

  it("có đủ lớp 8v: rừng đào, sương hồ, tia trăng, dải núi nhiều lớp, lớp phủ đảo", () => {
    const realm = createTienCanhRealm({ seed: SEED });
    for (const name of ["sakura-grove", "lake-mist", "moon-rays", "island-dressing"]) expect(realm.scene.getObjectByName(name), name).toBeDefined();
    expect(realm.scene.children.filter((node) => node.name === "mountains")).toHaveLength(5);
  });

  it("ngân sách vẽ: số lệnh vẽ ≤ 125 (đo 119, trước 8v là 145) và tam giác ≤ 260 nghìn (đo 248 nghìn, trước 8v là 229 nghìn: chi tiết tháp thêm tam giác nhưng gộp mesh)", () => {
    const realm = createTienCanhRealm({ seed: SEED });
    realm.setQuality(FILM_QUALITY);
    let calls = 0;
    let triangles = 0;
    realm.scene.traverseVisible((node) => {
      const mesh = node as Mesh;
      if (!mesh.isMesh) return;
      const { geometry } = mesh;
      const vertices = geometry.index ? geometry.index.count : geometry.getAttribute("position").count;
      calls += 1;
      triangles += (vertices / 3) * ((node as InstancedMesh).isInstancedMesh ? (node as InstancedMesh).count : 1);
    });
    expect(calls).toBeLessThanOrEqual(DRAW_CALL_BUDGET);
    expect(triangles).toBeLessThanOrEqual(TRIANGLE_BUDGET);
  });

  it("sương hồ và hoa đào mỏng đi theo particleDensity", () => {
    const realm = createTienCanhRealm({ seed: SEED });
    const blossoms = realm.scene.getObjectByName("sakura-blossoms") as InstancedMesh;
    const mist = realm.scene.getObjectByName("lake-mist") as Mesh;
    const strength = () => (mist.material as ShaderMaterial).uniforms.uStrength.value as number;
    realm.setQuality(FILM_QUALITY);
    const full = blossoms.count;
    expect(strength()).toBeCloseTo(1, 6);
    realm.setQuality({ ...FILM_QUALITY, particleDensity: 0.2 });
    expect(blossoms.count).toBeLessThan(full);
    expect(blossoms.count).toBeGreaterThan(full * 0.4);
    expect(strength()).toBeLessThan(1);
  });

  it("đèn trăng đặt phía trăng, trên mặt hồ, chiếu về tháp", () => {
    const realm = createTienCanhRealm({ seed: SEED });
    const light = realm.scene.children.find((node) => (node as DirectionalLight).isDirectionalLight) as DirectionalLight;
    const moon = realm.scene.getObjectByName("moon")!.getWorldPosition(new Vector3()).normalize();
    const pagoda = pagodaBox(realm).getCenter(new Vector3());
    expect(light.position.y).toBeGreaterThan(0);
    expect(light.target.getWorldPosition(new Vector3()).distanceTo(pagoda)).toBeLessThan(pagodaBox(realm).getSize(new Vector3()).y);
    const fromTarget = light.position.clone().sub(light.target.position).normalize();
    expect(fromTarget.dot(moon)).toBeGreaterThan(0.95);
  });

  it("dispose chỉ huỷ đồ realm tự dựng, không huỷ mesh ngoại trong scene", () => {
    const realm = createTienCanhRealm({ seed: SEED });
    const foreign = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
    realm.scene.add(foreign);
    const geometrySpy = vi.spyOn(foreign.geometry, "dispose");
    const materialSpy = vi.spyOn(foreign.material, "dispose");
    realm.dispose();
    expect(geometrySpy).not.toHaveBeenCalled();
    expect(materialSpy).not.toHaveBeenCalled();
  });

  it("dispose giải phóng mỗi geometry/material/texture đúng 1 lần", () => {
    const realm = createTienCanhRealm({ seed: SEED });
    const disposables = new Set<{ dispose(): void; userData?: Record<string, unknown> }>();
    const collectTexture = (value: unknown) => {
      if ((value as Texture | null)?.isTexture) disposables.add(value as Texture);
    };
    realm.scene.traverse((node) => {
      const mesh = node as { geometry?: BufferGeometry; material?: Material | Material[] };
      if (mesh.geometry) disposables.add(mesh.geometry);
      const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
      for (const material of materials) {
        disposables.add(material);
        Object.values((material as ShaderMaterial).uniforms ?? {}).forEach((uniform) => collectTexture(uniform.value));
        collectTexture((material as { map?: unknown }).map);
      }
    });
    collectTexture(realm.scene.background);
    const spies = [...disposables].map((item) => ({ item, spy: vi.spyOn(item, "dispose") }));
    expect(spies.length).toBeGreaterThan(5);
    realm.dispose();
    for (const { item, spy } of spies) expect(spy).toHaveBeenCalledTimes(isShared(item) ? 0 : 1);
  });
});

describe("Tiên cảnh: dữ liệu thuần dùng chung giữa các lần dựng (chuyển cảnh không dựng lại)", () => {
  const meshesOf = (realm: ReturnType<typeof createTienCanhRealm>, name: string): Mesh[] => {
    const found: Mesh[] = [];
    realm.scene.traverse((node) => {
      if (node.name === name) found.push(node as Mesh);
    });
    return found;
  };

  it.each(["rock", "sakura-trunks", "sky-island"])("%s: cùng seed dùng chung geometry đã đánh dấu, vật liệu riêng", (name) => {
    const first = meshesOf(createTienCanhRealm({ seed: SEED }), name);
    const second = meshesOf(createTienCanhRealm({ seed: SEED }), name);
    expect(first.length).toBeGreaterThan(0);
    first.forEach((mesh, index) => {
      expect(second[index].geometry).toBe(mesh.geometry);
      expect(isShared(mesh.geometry)).toBe(true);
    });
    expect(second[0].material).not.toBe(first[0].material);
  });

  it("texture hoa đào dùng chung và dispose cõi không giải phóng nó", () => {
    const [first] = meshesOf(createTienCanhRealm({ seed: SEED }), "sakura-blossoms") as InstancedMesh[];
    const realm = createTienCanhRealm({ seed: SEED });
    const [second] = meshesOf(realm, "sakura-blossoms") as InstancedMesh[];
    const map = (second.material as unknown as { map: Texture }).map;
    expect((first.material as unknown as { map: Texture }).map).toBe(map);
    const disposed = vi.spyOn(map, "dispose");
    realm.dispose();
    expect(disposed).not.toHaveBeenCalled();
  });
});
