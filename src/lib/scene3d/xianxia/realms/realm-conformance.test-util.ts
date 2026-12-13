import {
  Box3,
  DataTexture,
  type BufferGeometry,
  type InstancedMesh,
  type Material,
  type Mesh,
  type Object3D,
  type ShaderMaterial,
  type Texture,
  type WebGLRenderTarget,
} from "three";
import { describe, expect, it, vi } from "vitest";
import { FILM_QUALITY, stillQuality } from "@/lib/scene3d/xianxia/quality";
import type { RealmId } from "@/lib/scene3d/xianxia/realm";
import { LAYER_KEY, PARTICLE_BASE_KEY, visibleCount } from "@/lib/scene3d/xianxia/realms/particles";
import type { Realm } from "@/lib/scene3d/xianxia/realms/realm-contract";
import { isValidLook } from "@/lib/scene3d/xianxia/realms/realm-look";
import { isShared } from "@/lib/scene3d/xianxia/realms/shared-assets";
import { landscapeShare, MIN_SAMPLES_IN_FREE_BAND, MIN_SAMPLES_OUTSIDE_CONTENT, portraitShare } from "@/lib/scene3d/xianxia/realms/web-paths.test-util";

/** Mô tả một cõi để chạy bộ test hợp đồng chung; `webObstacles` là tên các vật trong cảnh mà nhân vật phải tránh xuyên qua. */
export type ConformanceSpec = {
  id: RealmId;
  create: (seed: number) => Realm;
  budget: { calls: number; triangles: number };
  webObstacles: readonly string[];
  /** Ngân sách dựng riêng (ms) khi cõi không đạt 40 ms; phải < 50 ms (ngưỡng long task) và có Ruling kèm số đo. */
  buildBudgetMs?: number;
};

const SEED = 5;
/** Tối đa 3 lớp trong suốt phủ gần kín màn mỗi cõi (Global Constraints); đo độ phủ màn bằng hình chiếu không có nghĩa với lớp nhiễu nên đếm số lớp đánh dấu. */
const MAX_FULLSCREEN_LAYERS = 3;
const DIRECT_TIME_SEC = 6;
const INTERMEDIATE_TIME_SEC = 3.3;
/** Các trạm mà route web dùng (dung-nham không có route). */
const WEB_STATIONS: readonly RealmId[] = ["tien-canh", "day-bien", "thu-cac", "bien-may", "tran-phap"];
const OBSTACLE_CLEARANCE = 4;
const SNAPSHOT_TOLERANCE = 1e-9;
const HALF_DENSITY = 0.5;
const ACTOR_DETAIL_LOW = 0.5;
/** Dung sai đo thời gian: nhóm đo chạy một mình trong project `timing` nên chỉ cần dư cho nhiễu lập lịch. */
const TIMING_TOLERANCE = 1.25;
const BUILD_BUDGET_MS = 40;
const BUILD_SAMPLES = 5;
const WARMUP_RUNS = 3;
const UPDATE_BUDGET_MS = 1;
const UPDATE_FRAMES = 600;
const UPDATE_ROUNDS = 5;
const FRAME_STEP_SEC = 1 / 60;
const MATRIX_ELEMENTS = 16;
const PLACEMENT_SHIFT = 100;
const FOV_SHIFT = 10;
const MIN_DISPOSABLES = 5;
const TEXTURE_SLOTS = ["map", "bumpMap", "emissiveMap", "alphaMap", "normalMap"] as const;

type Disposable = { dispose(): void; userData?: Record<string, unknown> };

const materialsOf = (node: Object3D): Material[] => {
  const { material } = node as { material?: Material | Material[] };
  if (!material) return [];
  return Array.isArray(material) ? material : [material];
};

const uniformsOf = (material: Material): Record<string, { value: unknown }> => (material as ShaderMaterial).uniforms ?? {};

function collectTextures(material: Material, into: Set<Disposable>): void {
  for (const uniform of Object.values(uniformsOf(material))) {
    if ((uniform.value as Texture | null)?.isTexture) into.add(uniform.value as Texture);
  }
  for (const slot of TEXTURE_SLOTS) {
    const texture = (material as unknown as Record<string, Texture | null | undefined>)[slot];
    if (texture?.isTexture) into.add(texture);
  }
}

function collectDisposables(realm: Realm): Set<Disposable> {
  const found = new Set<Disposable>();
  realm.scene.traverse((node) => {
    const { geometry } = node as { geometry?: BufferGeometry };
    if (geometry) found.add(geometry);
    for (const material of materialsOf(node)) {
      found.add(material);
      collectTextures(material, found);
    }
    if ((node as InstancedMesh).isInstancedMesh) found.add(node as InstancedMesh);
  });
  if ((realm.scene.background as Texture | null)?.isTexture) found.add(realm.scene.background as Texture);
  return found;
}

function pushNumericUniforms(node: Object3D, into: Array<number | boolean>): void {
  for (const material of materialsOf(node)) {
    for (const uniform of Object.values(uniformsOf(material))) if (typeof uniform.value === "number") into.push(uniform.value);
  }
}

function pushTransform(node: Object3D, into: Array<number | boolean>): void {
  into.push(...node.position.toArray(), node.rotation.x, node.rotation.y, node.rotation.z, ...node.scale.toArray());
}

/** Ảnh chụp trạng thái phụ thuộc thời gian: mọi uniform số, transform mọi Object3D và mọi ma trận instance đang hiện. */
function timeSnapshotOf(realm: Realm): number[] {
  const values: Array<number | boolean> = [];
  realm.scene.traverse((node) => {
    pushNumericUniforms(node, values);
    pushTransform(node, values);
    const instanced = node as InstancedMesh;
    if (instanced.isInstancedMesh) values.push(...Array.from(instanced.instanceMatrix.array.slice(0, instanced.count * MATRIX_ELEMENTS)));
  });
  return values.map(Number);
}

/** Ảnh chụp mọi giá trị chất lượng nhìn thấy được: uniform số, độ đục vật liệu, số instance, vùng vẽ, cờ hiện. */
function qualitySnapshotOf(realm: Realm): Array<number | boolean> {
  const values: Array<number | boolean> = [];
  realm.scene.traverse((node) => {
    values.push(node.visible);
    pushNumericUniforms(node, values);
    for (const material of materialsOf(node)) values.push(material.opacity, material.visible);
    const { geometry } = node as { geometry?: BufferGeometry & { instanceCount?: number } };
    if (geometry) values.push(geometry.drawRange.start, geometry.drawRange.count, geometry.instanceCount ?? 0);
    if ((node as InstancedMesh).isInstancedMesh) values.push((node as InstancedMesh).count);
  });
  return values;
}

function expectSameNumbers(actual: readonly number[], expected: readonly number[]): void {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((value, index) => expect(Math.abs(value - expected[index])).toBeLessThan(SNAPSHOT_TOLERANCE));
}

function countDrawLoad(realm: Realm): { calls: number; triangles: number } {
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
  return { calls, triangles };
}

function findMeshesMarkedBy(realm: Realm, key: string): Mesh[] {
  const found: Mesh[] = [];
  realm.scene.traverse((node) => {
    if (node.userData[key] !== undefined) found.push(node as Mesh);
  });
  return found;
}

/** Độ đục hiệu dụng của một lớp trong suốt: uniform `uStrength` nếu có, không thì `material.opacity`. */
function effectiveOpacity(layer: Mesh): number {
  const [material] = materialsOf(layer);
  const strength = uniformsOf(material).uStrength?.value;
  return typeof strength === "number" ? strength : material.opacity;
}

/** Trung vị thời gian chạy (ms) của `action` trong `samples` lần. */
function medianMs(samples: number, action: () => void): number {
  const durations = Array.from({ length: samples }, () => {
    const start = performance.now();
    action();
    return performance.now() - start;
  }).sort((first, second) => first - second);
  return durations[Math.floor(durations.length / 2)];
}

function obstacleBox(realm: Realm, names: readonly string[]): Box3 {
  const box = new Box3();
  for (const name of names) {
    const object = realm.scene.getObjectByName(name);
    if (!object) throw new Error(`Thiếu vật cản "${name}" trong cảnh`);
    box.union(new Box3().setFromObject(object));
  }
  return box.expandByScalar(OBSTACLE_CLEARANCE);
}

function describeStructure(spec: ConformanceSpec): void {
  it("(a) nền cảnh đục: scene.background khác null", () => {
    expect(spec.create(SEED).scene.background).not.toBeNull();
  });

  it("(b) stationFor luôn trả bản sao, sửa kết quả không đổi lần sau", () => {
    const realm = spec.create(SEED);
    for (const requested of WEB_STATIONS) {
      const first = realm.stationFor(requested);
      const original = structuredClone(first);
      first.position[0] += PLACEMENT_SHIFT;
      first.target[1] += PLACEMENT_SHIFT;
      first.fov += FOV_SHIFT;
      expect(realm.stationFor(requested)).toEqual(original);
    }
  });

  it("(h) look hợp lệ", () => {
    expect(isValidLook(spec.create(SEED).look)).toBe(true);
  });

  it("(i) mọi texture của cõi là DataTexture hoặc render target", () => {
    const textures = [...collectDisposables(spec.create(SEED))].filter((item) => (item as Texture).isTexture) as Texture[];
    for (const texture of textures) expect(texture instanceof DataTexture || (texture as unknown as WebGLRenderTarget).isWebGLRenderTarget).toBe(true);
  });
}

function describeDeterminism(spec: ConformanceSpec): void {
  it("(c) thuần theo t: update(6) trực tiếp bằng đi tới; t chạy lùi 6 → 0 → 3,3 bằng realm mới update(3,3); vừa dựng bằng sau update(0)", () => {
    const direct = spec.create(SEED);
    const stepped = spec.create(SEED);
    direct.update(DIRECT_TIME_SEC);
    stepped.update(0);
    stepped.update(INTERMEDIATE_TIME_SEC);
    stepped.update(DIRECT_TIME_SEC);
    expectSameNumbers(timeSnapshotOf(direct), timeSnapshotOf(stepped));
    const rewound = spec.create(SEED);
    const freshAtIntermediate = spec.create(SEED);
    rewound.update(DIRECT_TIME_SEC);
    rewound.update(0);
    rewound.update(INTERMEDIATE_TIME_SEC);
    freshAtIntermediate.update(INTERMEDIATE_TIME_SEC);
    expectSameNumbers(timeSnapshotOf(rewound), timeSnapshotOf(freshAtIntermediate));
    const fresh = spec.create(SEED);
    const zeroed = spec.create(SEED);
    zeroed.update(0);
    expectSameNumbers(timeSnapshotOf(fresh), timeSnapshotOf(zeroed));
  });
}

function describeQualityKnobs(spec: ConformanceSpec): void {
  it("(d) có hạt đánh dấu markParticles và số hạt hiện theo particleDensity (cả ảnh tĩnh)", () => {
    const realm = spec.create(SEED);
    const particles = findMeshesMarkedBy(realm, PARTICLE_BASE_KEY) as InstancedMesh[];
    expect(particles.length).toBeGreaterThanOrEqual(1);
    for (const quality of [{ ...FILM_QUALITY, particleDensity: HALF_DENSITY }, stillQuality(FILM_QUALITY)]) {
      realm.setQuality(quality);
      for (const mesh of particles) expect(mesh.count).toBe(visibleCount(mesh.userData[PARTICLE_BASE_KEY] as number, quality.particleDensity));
    }
  });

  it("(j) cảnh vật không đọc actorDetail: chỉ đổi actorDetail thì mọi uniform, số instance, cờ hiện giữ nguyên", () => {
    const detailed = spec.create(SEED);
    const coarse = spec.create(SEED);
    detailed.setQuality({ ...FILM_QUALITY, actorDetail: 1 });
    coarse.setQuality({ ...FILM_QUALITY, actorDetail: ACTOR_DETAIL_LOW });
    expect(qualitySnapshotOf(coarse)).toEqual(qualitySnapshotOf(detailed));
  });

  it("(k) lớp trong suốt markLayer mỏng đi khi mật độ hạt giảm", () => {
    const realm = spec.create(SEED);
    const layers = findMeshesMarkedBy(realm, LAYER_KEY);
    expect(layers.length).toBeGreaterThanOrEqual(1);
    expect(layers.length).toBeLessThanOrEqual(MAX_FULLSCREEN_LAYERS);
    realm.setQuality(FILM_QUALITY);
    const full = layers.map(effectiveOpacity);
    realm.setQuality({ ...FILM_QUALITY, particleDensity: HALF_DENSITY });
    layers.forEach((layer, index) => expect(effectiveOpacity(layer)).toBeLessThan(full[index]));
  });
}

function describeBudgets(spec: ConformanceSpec): void {
  it("(e) ngân sách vẽ: số lệnh và số tam giác", () => {
    const realm = spec.create(SEED);
    realm.setQuality(FILM_QUALITY);
    const load = countDrawLoad(realm);
    expect(load.calls).toBeLessThanOrEqual(spec.budget.calls);
    expect(load.triangles).toBeLessThanOrEqual(spec.budget.triangles);
  });

  it("(f) dispose giải phóng mỗi geometry/material/instance/texture riêng đúng 1 lần, không đụng tài sản dùng chung", () => {
    const realm = spec.create(SEED);
    const spies = [...collectDisposables(realm)].map((item) => ({ item, spy: vi.spyOn(item, "dispose") }));
    expect(spies.length).toBeGreaterThan(MIN_DISPOSABLES);
    realm.dispose();
    for (const { item, spy } of spies) expect(spy).toHaveBeenCalledTimes(isShared(item) ? 0 : 1);
  });
}

function describeActorPaths(spec: ConformanceSpec): void {
  const realm = spec.create(SEED);
  const obstacle = obstacleBox(realm, spec.webObstacles);

  it.each(WEB_STATIONS)("(g) trạm %s, bố cục ngang: ≥70% ngoài cột nội dung, ≥50% trong dải trống, không xuyên vật cản", (station) => {
    const { dragon, phoenix } = realm.actorPathsFor(station, "web");
    for (const path of [dragon, phoenix]) {
      const share = landscapeShare(path, realm.stationFor(station), obstacle);
      expect(share.outsideContent).toBeGreaterThanOrEqual(MIN_SAMPLES_OUTSIDE_CONTENT);
      expect(share.inFreeBand).toBeGreaterThanOrEqual(MIN_SAMPLES_IN_FREE_BAND);
      expect(share.insideObstacle).toBe(0);
    }
  });

  it.each(WEB_STATIONS)("(g) trạm %s, bố cục dọc: ≥70% không che tiêu đề/thẻ, không xuyên vật cản", (station) => {
    const { dragon, phoenix } = realm.actorPathsFor(station, "web-portrait");
    for (const path of [dragon, phoenix]) {
      const share = portraitShare(path, realm.stationFor(station), obstacle);
      expect(share.clear).toBeGreaterThanOrEqual(MIN_SAMPLES_OUTSIDE_CONTENT);
      expect(share.insideObstacle).toBe(0);
    }
  });

  it("(g) rồng và phượng ngược chiều; dọc khác ngang; film khác web", () => {
    for (const station of WEB_STATIONS) {
      const landscape = realm.actorPathsFor(station, "web");
      const portrait = realm.actorPathsFor(station, "web-portrait");
      const film = realm.actorPathsFor(station, "film");
      for (const pair of [landscape, portrait, film]) expect(Math.sign(pair.dragon.speed)).not.toBe(Math.sign(pair.phoenix.speed));
      expect(portrait.phoenix.center).not.toEqual(landscape.phoenix.center);
      expect(film.dragon.center).not.toEqual(landscape.dragon.center);
    }
  });
}

/** Bộ test hợp đồng chung cho mọi cõi: nền, trạm, thuần theo t, hạt, ngân sách, dispose, đường bay web, look, texture, núm chất lượng, thời gian. */
export function describeRealmConformance(spec: ConformanceSpec): void {
  describe(`hợp đồng cõi ${spec.id}`, () => {
    describeStructure(spec);
    describeDeterminism(spec);
    describeQualityKnobs(spec);
    describeBudgets(spec);
    describe("đường bay nhân vật", () => describeActorPaths(spec));
  });
}

/**
 * Nhóm đo thời gian dựng và cập nhật cõi: trung vị 5 lần sau 3 lần làm nóng, dung sai 1,25.
 *
 * @remarks Phải chạy trong project vitest `timing` (tuần tự, sau các project khác) để không tranh CPU với test song song.
 */
export function describeRealmTiming(spec: ConformanceSpec): void {
  const buildBudgetMs = spec.buildBudgetMs ?? BUILD_BUDGET_MS;
  describe(`thời gian cõi ${spec.id}`, () => {
    it(`dựng cõi: trung vị ${BUILD_SAMPLES} lần ≤ ${buildBudgetMs} ms (dung sai ${TIMING_TOLERANCE}) sau ${WARMUP_RUNS} lần làm nóng`, () => {
      for (let warmup = 0; warmup < WARMUP_RUNS; warmup += 1) spec.create(SEED);
      expect(medianMs(BUILD_SAMPLES, () => spec.create(SEED))).toBeLessThanOrEqual(buildBudgetMs * TIMING_TOLERANCE);
    });

    it(`update(t) trung bình ≤ ${UPDATE_BUDGET_MS} ms (dung sai ${TIMING_TOLERANCE}) trên ${UPDATE_FRAMES} khung, trung vị ${UPDATE_ROUNDS} vòng`, () => {
      const realm = spec.create(SEED);
      realm.setQuality(FILM_QUALITY);
      realm.update(0);
      const roundMs = medianMs(UPDATE_ROUNDS, () => {
        for (let frame = 0; frame < UPDATE_FRAMES; frame += 1) realm.update(frame * FRAME_STEP_SEC);
      });
      expect(roundMs / UPDATE_FRAMES).toBeLessThanOrEqual(UPDATE_BUDGET_MS * TIMING_TOLERANCE);
    });
  });
}
