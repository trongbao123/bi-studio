import { Group, PerspectiveCamera, Scene, Vector3, type Camera, type Mesh, type Object3D, type ShaderMaterial, type WebGLRenderer } from "three";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { XianxiaActor } from "@/lib/scene3d/xianxia/actor";
import { cameraDrift, cameraFlight, COMMIT_PROGRESS, LOOK_BLEND, lookBlend, TRANSITION_SEC } from "@/lib/scene3d/xianxia/camera-flight";
import { coreOpacity, type CloudBank } from "@/lib/scene3d/xianxia/cloud-bank";
import { createRandom } from "@/lib/scene3d/random";
import { flightPoint, type FlightPath, type Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import type { PostChain, PostChainFactory, PostChainPlan } from "@/lib/scene3d/xianxia/post-fx";
import { FILM_QUALITY, STILL_PARTICLE_FACTOR, type RenderQuality } from "@/lib/scene3d/xianxia/quality";
import { resolveFilmWorldRequest, type RealmId } from "@/lib/scene3d/xianxia/realm";
import type { ActorLayout, CameraStation, Realm, RealmFactory } from "@/lib/scene3d/xianxia/realms/realm-contract";
import { mixLook, type RealmLook } from "@/lib/scene3d/xianxia/realms/realm-look";
import { createRealm, hasRealm } from "@/lib/scene3d/xianxia/realms/registry";
import { releaseSharedAssets, resetSharedAssetsForTest } from "@/lib/scene3d/xianxia/realms/shared-assets";
import { TIEN_CANH_LOOK } from "@/lib/scene3d/xianxia/realms/tien-canh-look";
import { TIEN_CANH_STATIONS } from "@/lib/scene3d/xianxia/realms/tien-canh-layout";
import { createXianxiaWorld, STILL_DIM, type RealmSwitch } from "@/lib/scene3d/xianxia/world";

const made = vi.hoisted(() => ({ dragons: [] as XianxiaActor[], phoenixes: [] as XianxiaActor[], banks: [] as CloudBank[], disposedDragons: 0 }));

vi.mock("@/lib/scene3d/xianxia/phoenix", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/scene3d/xianxia/phoenix")>();
  return {
    ...original,
    createPhoenix: (options: Parameters<typeof original.createPhoenix>[0]) => {
      const actor = original.createPhoenix(options);
      made.phoenixes.push(actor);
      return actor;
    },
  };
});

vi.mock("@/lib/scene3d/xianxia/realms/shared-assets", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/scene3d/xianxia/realms/shared-assets")>();
  return { ...original, releaseSharedAssets: vi.fn(original.releaseSharedAssets) };
});

vi.mock("@/lib/scene3d/xianxia/cloud-bank", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/scene3d/xianxia/cloud-bank")>();
  return {
    ...original,
    createCloudBank: (options: Parameters<typeof original.createCloudBank>[0]) => {
      const bank = original.createCloudBank(options);
      made.banks.push(bank);
      return bank;
    },
  };
});

vi.mock("@/lib/scene3d/xianxia/dragon", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/scene3d/xianxia/dragon")>();
  return {
    ...original,
    createDragon: (options: Parameters<typeof original.createDragon>[0]) => {
      const actor = original.createDragon(options);
      const dispose = actor.dispose.bind(actor);
      actor.dispose = () => {
        made.disposedDragons += 1;
        dispose();
      };
      made.dragons.push(actor);
      return actor;
    },
  };
});

const SIZE = { width: 640, height: 360 };
const DIRECT: RenderQuality = { ...FILM_QUALITY, postFx: false };
const IDENTITY = (id: RealmId): RealmId => id;
const FAKE_LOOK: RealmLook = { ...structuredClone(TIEN_CANH_LOOK), exposure: 0.8, haze: 0.004, bloomStrength: 0.5 };
const FRAME_STEP = 1 / 60;
const NO_OFFSET: Vec3 = [0, 0, 0];
const POSITION_TOLERANCE = 1e-6;
const DRIFT_BOUND = 0.5;

type ActorPaths = ReturnType<Realm["actorPathsFor"]>;
type FakeRealm = Omit<Realm, "actorPathsFor"> & {
  actorPathsFor: Mock<(requested: RealmId, layout: ActorLayout) => ActorPaths>;
  disposeCount: () => number;
  setQualityCalls: RenderQuality[];
};

function pathFor(index: number): FlightPath {
  return { center: [6 + index, 17, -18 + index], radius: [32, 8, 11], speed: 6, seed: 7 + index };
}

type FactoryOptions = { offsets?: readonly Vec3[]; looks?: readonly RealmLook[] };

const shiftStation = (station: CameraStation, offset: Vec3): CameraStation => ({
  position: [station.position[0] + offset[0], station.position[1] + offset[1], station.position[2] + offset[2]],
  target: [station.target[0] + offset[0], station.target[1] + offset[1], station.target[2] + offset[2]],
  fov: station.fov,
});

function makeRealmFactory(options: FactoryOptions = {}) {
  const realms: FakeRealm[] = [];
  const factory: RealmFactory = (id) => {
    const index = realms.length;
    const offset = options.offsets?.[index] ?? NO_OFFSET;
    const setQualityCalls: RenderQuality[] = [];
    let disposed = 0;
    const realm: FakeRealm = {
      id,
      scene: new Scene(),
      look: options.looks?.[index] ?? FAKE_LOOK,
      stationFor: (requested) => shiftStation(TIEN_CANH_STATIONS[requested], offset),
      actorPathsFor: vi.fn<(requested: RealmId, layout: ActorLayout) => ActorPaths>(() => ({ dragon: pathFor(index), phoenix: pathFor(index + 4) })),
      update: vi.fn(),
      setQuality: (q) => setQualityCalls.push(q),
      dispose: () => {
        disposed += 1;
      },
      disposeCount: () => disposed,
      setQualityCalls,
    };
    realms.push(realm);
    return realm;
  };
  return { factory, realms };
}

type CompileMode = "auto" | "manual" | "reject";

type CompileCall = { object: Object3D; targetScene: Scene | undefined; boundTarget: unknown };

const FLUSH_TURNS = 8;

function makeRenderer() {
  const drawn: Array<{ scene: Scene; camera: PerspectiveCamera }> = [];
  const gates: Array<() => void> = [];
  const compiles: CompileCall[] = [];
  let pixelRatio = 2;
  const state = { mode: "auto" as CompileMode, compileError: new Error("compile hỏng"), renderTarget: null as unknown };
  const renderer = {
    render: vi.fn((scene: Scene, camera: PerspectiveCamera) => drawn.push({ scene, camera })),
    getPixelRatio: () => pixelRatio,
    getRenderTarget: vi.fn(() => state.renderTarget),
    setRenderTarget: vi.fn((target: unknown) => {
      state.renderTarget = target;
    }),
    compileAsync: vi.fn((object: Object3D, _camera: Camera, targetScene?: Scene) => {
      compiles.push({ object, targetScene, boundTarget: state.renderTarget });
      if (state.mode === "reject") return Promise.reject(state.compileError);
      if (state.mode === "auto") return Promise.resolve();
      return new Promise<void>((resolve) => gates.push(resolve));
    }),
    setClearColor: vi.fn(),
    toneMapping: 0,
    toneMappingExposure: 1,
  };
  return {
    renderer: renderer as unknown as WebGLRenderer,
    spy: renderer,
    drawn,
    compiles,
    state,
    setPixelRatio: (value: number) => {
      pixelRatio = value;
    },
    openGates: () => gates.splice(0).forEach((open) => open()),
    /** Mỗi đối tượng biên dịch được gửi ở một tác vụ riêng: nhường vài nhịp, mở cổng mỗi nhịp tới khi mọi lời gọi đã tới. */
    flushCompiles: async () => {
      for (let turn = 0; turn < FLUSH_TURNS; turn += 1) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        gates.splice(0).forEach((open) => open());
      }
    },
  };
}

function makeChainFactory(drawn: Array<{ scene: Scene; camera: PerspectiveCamera }>) {
  const chains: Array<{ plan: PostChainPlan; target: object; chain: PostChain & { render: ReturnType<typeof vi.fn>; setSize: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn>; setLook: ReturnType<typeof vi.fn>; setTime: ReturnType<typeof vi.fn> } }> = [];
  const factory = vi.fn<PostChainFactory>((_renderer, plan) => {
    const target = { name: `scene-target-${chains.length}` };
    const chain = { render: vi.fn((scene: Scene, camera: PerspectiveCamera) => drawn.push({ scene, camera })), setSize: vi.fn(), dispose: vi.fn(), setLook: vi.fn(), setTime: vi.fn(), sceneTarget: vi.fn(() => target as never) };
    chains.push({ plan, target, chain });
    return chain as unknown as PostChain;
  });
  return { factory, chains };
}

type Rig = ReturnType<typeof buildRig>;

function buildRig(over: { quality?: RenderQuality; resolveRealm?: (id: RealmId) => RealmId; dragonModel?: Group; actorLayout?: ActorLayout; factory?: FactoryOptions } = {}) {
  const banksBefore = made.banks.length;
  const realmSet = makeRealmFactory(over.factory);
  const rendererSet = makeRenderer();
  const chainSet = makeChainFactory(rendererSet.drawn);
  const onError = vi.fn();
  const world = createXianxiaWorld({
    renderer: rendererSet.renderer,
    size: SIZE,
    quality: over.quality ?? DIRECT,
    dragonModel: over.dragonModel,
    actorLayout: over.actorLayout,
    realmFactory: realmSet.factory,
    resolveRealm: over.resolveRealm ?? IDENTITY,
    postChainFactory: chainSet.factory,
    onError,
  });
  const banks = made.banks.slice(banksBefore);
  return { world, onError, banks, ...realmSet, ...rendererSet, ...chainSet };
}

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const choice = (realm: RealmId, still = false) => ({ realm, still });

async function readyRig(over: Parameters<typeof buildRig>[0] = {}): Promise<Rig> {
  const rig = buildRig(over);
  await rig.world.setRealm(choice("tien-canh"));
  return rig;
}

function lastCameraPosition(rig: Rig): number[] {
  return rig.drawn.at(-1)!.camera.position.toArray();
}

function dragonHead(index: number) {
  return made.dragons[index].headPosition();
}

beforeEach(() => {
  made.dragons.length = 0;
  made.phoenixes.length = 0;
  made.banks.length = 0;
  made.disposedDragons = 0;
  resetSharedAssetsForTest();
  vi.mocked(releaseSharedAssets).mockClear();
});

describe("renderAt là hàm thuần của t tuyệt đối", () => {
  it("(a) renderAt(6) trên world mới bằng renderAt(0) rồi renderAt(6)", async () => {
    const fresh = await readyRig();
    const stepped = await readyRig();
    fresh.world.renderAt(6);
    stepped.world.renderAt(0);
    stepped.world.renderAt(6);
    lastCameraPosition(fresh).forEach((value, axis) => expect(Math.abs(value - lastCameraPosition(stepped)[axis])).toBeLessThan(POSITION_TOLERANCE));
    dragonHead(0).forEach((value, axis) => expect(Math.abs(value - dragonHead(1)[axis])).toBeLessThan(POSITION_TOLERANCE));
  });
});

describe("chờ biên dịch rồi mới bay", () => {
  it("(b) trước compile vẽ cõi cũ và bận; sau compile bay 1,2 giây rồi hết bận", async () => {
    const rig = await readyRig();
    const oldScene = rig.realms[0].scene;
    rig.state.mode = "manual";
    const switching = rig.world.setRealm(choice("thu-cac"));
    rig.world.renderAt(2);
    expect(rig.drawn.at(-1)!.scene).toBe(oldScene);
    expect(rig.world.isBusy()).toBe(true);
    await rig.flushCompiles();
    await expect(switching).resolves.toBe("applied");
    expect(rig.world.isBusy()).toBe(true);
    const start = 10;
    rig.world.renderAt(start);
    expect(rig.drawn.at(-1)!.scene).toBe(oldScene);
    expect(rig.world.isBusy()).toBe(true);
    rig.world.renderAt(start + TRANSITION_SEC - 0.01);
    expect(rig.world.isBusy()).toBe(true);
    rig.world.renderAt(start + TRANSITION_SEC);
    expect(rig.world.isBusy()).toBe(false);
    expect(rig.drawn.at(-1)!.scene).toBe(rig.realms[1].scene);
    expect(rig.realms[0].disposeCount()).toBe(1);
  });
});

describe("biên dịch không dồn vào tác vụ dựng cõi", () => {
  it("setRealm khác cõi chưa gửi lời gọi biên dịch nào trong cùng tác vụ; mỗi đối tượng được gửi ở một tác vụ riêng", async () => {
    const rig = await readyRig();
    rig.state.mode = "manual";
    const callsBefore = rig.compiles.length;
    const switching = rig.world.setRealm(choice("thu-cac"));
    expect(rig.compiles.length).toBe(callsBefore);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(rig.compiles.length).toBe(callsBefore + 1);
    await rig.flushCompiles();
    await expect(switching).resolves.toBe("applied");
    expect(rig.compiles.length).toBeGreaterThan(callsBefore + 1);
  });
});

describe("gọi dồn và lỗi", () => {
  it("(c) A→B→C: chỉ C sống, A và B dispose đúng 1 lần, kết quả superseded/superseded/applied", async () => {
    const rig = await readyRig();
    rig.state.mode = "manual";
    const first = rig.world.setRealm(choice("thu-cac"));
    const second = rig.world.setRealm(choice("bien-may"));
    const third = rig.world.setRealm(choice("tran-phap"));
    await rig.flushCompiles();
    const results: RealmSwitch[] = await Promise.all([first, second, third]);
    expect(results).toEqual(["superseded", "superseded", "applied"]);
    const [initial, a, b, c] = rig.realms;
    expect([initial.disposeCount(), a.disposeCount(), b.disposeCount(), c.disposeCount()]).toEqual([0, 1, 1, 0]);
  });

  it("(c) compileAsync reject thì failed, onError 1 lần, dispose realm mới, vẫn vẽ cõi cũ, không unhandled rejection", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    const rig = await readyRig();
    rig.state.mode = "reject";
    await expect(rig.world.setRealm(choice("thu-cac"))).resolves.toBe("failed");
    await settle();
    process.off("unhandledRejection", unhandled);
    expect(unhandled).not.toHaveBeenCalled();
    expect(rig.onError).toHaveBeenCalledTimes(1);
    expect(rig.onError).toHaveBeenCalledWith(rig.state.compileError);
    expect(rig.realms[1].disposeCount()).toBe(1);
    rig.world.renderAt(3);
    expect(rig.drawn.at(-1)!.scene).toBe(rig.realms[0].scene);
    expect(rig.world.isBusy()).toBe(false);
  });

  it("realmFactory ném thì failed và gọi onError", async () => {
    const rig = buildRig();
    const failing = createXianxiaWorld({
      renderer: rig.renderer,
      size: SIZE,
      quality: DIRECT,
      realmFactory: () => {
        throw new Error("dựng hỏng");
      },
      resolveRealm: IDENTITY,
      postChainFactory: rig.factory,
      onError: rig.onError,
    });
    await expect(failing.setRealm(choice("tien-canh"))).resolves.toBe("failed");
    expect(rig.onError).toHaveBeenCalledTimes(1);
  });
});

describe("cùng cõi, khác trạm", () => {
  it("(d) không dựng mới, bay 1,2 giây tới trạm mới; đúng choice hiện tại thì không bay", async () => {
    const rig = await readyRig({ resolveRealm: (id) => (id === "day-bien" ? "tien-canh" : id) });
    rig.world.renderAt(0);
    await expect(rig.world.setRealm(choice("day-bien"))).resolves.toBe("applied");
    expect(rig.realms).toHaveLength(1);
    expect(rig.world.isBusy()).toBe(true);
    rig.world.renderAt(5);
    rig.world.renderAt(5 + TRANSITION_SEC);
    expect(rig.world.isBusy()).toBe(false);
    const target = TIEN_CANH_STATIONS["day-bien"].position;
    lastCameraPosition(rig).forEach((value, axis) => expect(Math.abs(value - target[axis])).toBeLessThanOrEqual(DRIFT_BOUND));
    await expect(rig.world.setRealm(choice("day-bien"))).resolves.toBe("applied");
    expect(rig.world.isBusy()).toBe(false);
  });

  it("đổi still cùng cõi cũng bay", async () => {
    const rig = await readyRig();
    await rig.world.setRealm(choice("tien-canh", true));
    expect(rig.world.isBusy()).toBe(true);
  });
});

describe("đường bay theo trạm và bố cục", () => {
  it("(m) mặc định bố cục phim, lấy đường bay theo đúng trạm được yêu cầu", async () => {
    const rig = await readyRig();
    expect(rig.realms[0].actorPathsFor).toHaveBeenCalledWith("tien-canh", "film");
  });

  it("(n) actorLayout web được chuyển tới cõi", async () => {
    const rig = buildRig({ actorLayout: "web" });
    await rig.world.setRealm(choice("day-bien"));
    expect(rig.realms[0].actorPathsFor).toHaveBeenCalledWith("day-bien", "web");
  });

  it("(o) đổi trạm trong cùng một cõi thì rồng và phượng bay sang đường của trạm mới", async () => {
    const rig = buildRig({ actorLayout: "web", resolveRealm: () => "tien-canh" });
    await rig.world.setRealm(choice("tien-canh"));
    const stationPaths = { dragon: pathFor(20), phoenix: pathFor(24) };
    rig.realms[0].actorPathsFor.mockImplementation((requested) => (requested === "day-bien" ? stationPaths : { dragon: pathFor(0), phoenix: pathFor(4) }));
    const dragonSetPath = vi.spyOn(made.dragons[0], "setPath");
    rig.world.renderAt(3);
    await rig.world.setRealm(choice("day-bien"));
    rig.world.renderAt(4);
    expect(rig.realms).toHaveLength(1);
    expect(dragonSetPath).toHaveBeenCalledWith(stationPaths.dragon, TRANSITION_SEC);
  });
});

describe("chất lượng", () => {
  it("(f) setQuality lúc đang bay bị hoãn tới hết bay", async () => {
    const rig = await readyRig();
    await rig.world.setRealm(choice("thu-cac"));
    rig.world.renderAt(10);
    const half: RenderQuality = { ...DIRECT, particleDensity: 0.5 };
    rig.world.setQuality(half);
    rig.world.renderAt(10.5);
    const target = rig.realms[1];
    expect(rig.realms.flatMap((realm) => realm.setQualityCalls).some((q) => q.particleDensity === 0.5)).toBe(false);
    rig.world.renderAt(10 + TRANSITION_SEC);
    expect(target.setQualityCalls.at(-1)).toEqual(half);
  });

  it("(g) still: camera đứng yên, hạt ×0,4, lớp tối 0,35", async () => {
    const rig = await readyRig();
    await rig.world.setRealm(choice("day-bien", true));
    const scenes = rig.realms[1].scene;
    rig.world.renderAt(10);
    rig.world.renderAt(10 + TRANSITION_SEC);
    rig.world.renderAt(30);
    const settled = lastCameraPosition(rig);
    rig.world.renderAt(40);
    expect(lastCameraPosition(rig)).toEqual(settled);
    rig.world.renderAt(50);
    expect(lastCameraPosition(rig)).toEqual(settled);
    expect(rig.realms[1].setQualityCalls.at(-1)?.particleDensity).toBeCloseTo(DIRECT.particleDensity * STILL_PARTICLE_FACTOR, 12);
    const dim = scenes.getObjectByName("screen-dim") as unknown as { material: ShaderMaterial };
    expect(STILL_DIM).toBe(0.35);
    expect(dim.material.uniforms.uOpacity.value).toBe(0.35);
  });

  it("(g) still ngay từ lần dựng đầu", async () => {
    const rig = buildRig();
    await rig.world.setRealm(choice("tien-canh", true));
    rig.world.renderAt(1);
    const first = lastCameraPosition(rig);
    rig.world.renderAt(5);
    expect(lastCameraPosition(rig)).toEqual(first);
    expect(rig.realms[0].setQualityCalls.at(-1)?.particleDensity).toBeCloseTo(DIRECT.particleDensity * STILL_PARTICLE_FACTOR, 12);
    const dim = rig.realms[0].scene.getObjectByName("screen-dim") as unknown as { material: ShaderMaterial };
    expect(dim.material.uniforms.uOpacity.value).toBe(STILL_DIM);
  });
});

describe("hậu kỳ", () => {
  it("(h) postFx tắt: không gọi factory, vẽ thẳng renderer.render", async () => {
    const rig = await readyRig({ quality: DIRECT });
    rig.world.renderAt(1);
    expect(rig.factory).not.toHaveBeenCalled();
    expect(rig.spy.render).toHaveBeenCalled();
  });

  it("(h) postFx bật + pixelRatio 2: smaa false; resize về pixelRatio 1 thì smaa true và aspect theo kích thước", async () => {
    const rig = await readyRig({ quality: FILM_QUALITY });
    expect(rig.chains[0].plan).toEqual({ bloomScale: 0.5, smaa: false });
    rig.world.renderAt(1);
    expect(rig.chains[0].chain.render).toHaveBeenCalledTimes(1);
    rig.setPixelRatio(1);
    rig.world.resize({ width: 800, height: 400 });
    expect(rig.chains[0].chain.dispose).toHaveBeenCalledTimes(1);
    expect(rig.chains[1].plan).toEqual({ bloomScale: 0.5, smaa: true });
    expect(rig.chains[1].chain.setSize).toHaveBeenCalledWith(800, 400, 1);
    rig.world.renderAt(2);
    const camera = (rig.chains[1].chain.render.mock.calls[0] as [Scene, Camera])[1] as PerspectiveCamera;
    expect(camera.aspect).toBe(2);
  });

  it("(i) clear color có alpha 1", () => {
    const rig = buildRig();
    expect(rig.spy.setClearColor).toHaveBeenCalledWith(0x05060a, 1);
  });

  it("(k) setQuality đổi bloomScale dựng lại chain; tắt postFx bỏ chain; bật lại dựng với plan mới; chỉ đổi hạt thì giữ chain", async () => {
    const rig = await readyRig({ quality: FILM_QUALITY });
    rig.world.setQuality({ ...FILM_QUALITY, bloomScale: 0.25 });
    expect(rig.chains[0].chain.dispose).toHaveBeenCalledTimes(1);
    expect(rig.chains[1].plan.bloomScale).toBe(0.25);
    rig.world.setQuality({ ...FILM_QUALITY, bloomScale: 0.25, particleDensity: 0.5 });
    expect(rig.factory).toHaveBeenCalledTimes(2);
    rig.world.setQuality({ ...FILM_QUALITY, postFx: false, bloomScale: 0.25 });
    expect(rig.chains[1].chain.dispose).toHaveBeenCalledTimes(1);
    expect(rig.factory).toHaveBeenCalledTimes(2);
    const before = rig.spy.render.mock.calls.length;
    rig.world.renderAt(1);
    expect(rig.spy.render.mock.calls.length).toBe(before + 1);
    rig.world.setQuality({ ...FILM_QUALITY, bloomScale: 0.25 });
    expect(rig.factory).toHaveBeenCalledTimes(3);
    expect(rig.chains[2].plan.bloomScale).toBe(0.25);
  });

  it("(l) hạ DPR 2 → 1,5 rồi setQuality + resize: chain.setSize(w,h,1.5), smaa vẫn false; resize áp cả lúc bận", async () => {
    const rig = await readyRig({ quality: FILM_QUALITY });
    await rig.world.setRealm(choice("thu-cac"));
    expect(rig.world.isBusy()).toBe(true);
    rig.setPixelRatio(1.5);
    rig.world.setQuality({ ...FILM_QUALITY, bloomScale: 0.5, actorDetail: 0.5 });
    rig.world.resize(SIZE);
    expect(rig.chains[0].chain.setSize).toHaveBeenCalledWith(SIZE.width, SIZE.height, 1.5);
    expect(rig.chains[0].plan.smaa).toBe(false);
    expect(rig.factory).toHaveBeenCalledTimes(1);
  });
});

describe("dispose", () => {
  it("(j) giải phóng realm, actor, chain mỗi thứ đúng 1 lần", async () => {
    const rig = await readyRig({ quality: FILM_QUALITY });
    const actorDispose = vi.spyOn(made.dragons[0], "dispose");
    const bankDisposes = rig.banks.map((bank) => vi.spyOn(bank, "dispose"));
    rig.world.dispose();
    expect(rig.realms[0].disposeCount()).toBe(1);
    expect(actorDispose).toHaveBeenCalledTimes(1);
    expect(rig.chains[0].chain.dispose).toHaveBeenCalledTimes(1);
    bankDisposes.forEach((spy) => expect(spy).toHaveBeenCalledTimes(1));
  });

  it("releaseSharedAssets ném thì realm, actor, chain, hai khối mây vẫn được dispose đúng 1 lần", async () => {
    const rig = await readyRig({ quality: FILM_QUALITY });
    const actorDispose = vi.spyOn(made.dragons[0], "dispose");
    const bankDisposes = rig.banks.map((bank) => vi.spyOn(bank, "dispose"));
    vi.mocked(releaseSharedAssets).mockImplementationOnce(() => {
      throw new Error("release không cặp");
    });
    expect(() => rig.world.dispose()).toThrow("release không cặp");
    expect(rig.realms[0].disposeCount()).toBe(1);
    expect(actorDispose).toHaveBeenCalledTimes(1);
    expect(rig.chains[0].chain.dispose).toHaveBeenCalledTimes(1);
    bankDisposes.forEach((spy) => expect(spy).toHaveBeenCalledTimes(1));
  });

  it("dispose khi đang biên dịch: realm đang dựng được dispose, kết quả superseded", async () => {
    const rig = await readyRig();
    rig.state.mode = "manual";
    const switching = rig.world.setRealm(choice("thu-cac"));
    rig.world.dispose();
    rig.openGates();
    await expect(switching).resolves.toBe("superseded");
    expect(rig.realms[1].disposeCount()).toBe(1);
    expect(rig.realms[0].disposeCount()).toBe(1);
  });
});

afterEach(() => {
  made.dragons.length = 0;
});

describe("lỗi khi dựng cõi", () => {
  it("I-2: createModelDragon ném lúc dựng cõi đầu thì failed, onError, dọn realm, không reject", async () => {
    const rig = buildRig({ dragonModel: new Group() });
    await expect(rig.world.setRealm(choice("tien-canh"))).resolves.toBe("failed");
    expect(rig.onError).toHaveBeenCalledTimes(1);
    expect(rig.realms[0].disposeCount()).toBe(1);
    expect(rig.world.isBusy()).toBe(false);
    expect(() => rig.world.renderAt(1)).not.toThrow();
  });

  it("M3: stationFor ném thì failed và dispose realm vừa dựng", async () => {
    const rig = await readyRig();
    const realmSet = makeRealmFactory();
    const broken = createXianxiaWorld({
      renderer: rig.renderer,
      size: SIZE,
      quality: DIRECT,
      realmFactory: (id, seed) => Object.assign(realmSet.factory(id, seed), { stationFor: () => { throw new Error("không có trạm"); } }),
      resolveRealm: IDENTITY,
      postChainFactory: rig.factory,
      onError: rig.onError,
    });
    await expect(broken.setRealm(choice("thu-cac"))).resolves.toBe("failed");
    expect(rig.onError).toHaveBeenCalledTimes(1);
    expect(realmSet.realms.at(-1)!.disposeCount()).toBe(1);
  });

  it("M4: realm.setQuality ném thì failed và dispose realm", async () => {
    const rig = buildRig();
    const realmSet = makeRealmFactory();
    const failing = createXianxiaWorld({
      renderer: rig.renderer,
      size: SIZE,
      quality: DIRECT,
      realmFactory: (id, seed) => Object.assign(realmSet.factory(id, seed), { setQuality: () => { throw new Error("chất lượng hỏng"); } }),
      resolveRealm: IDENTITY,
      postChainFactory: rig.factory,
      onError: rig.onError,
    });
    await expect(failing.setRealm(choice("tien-canh"))).resolves.toBe("failed");
    expect(realmSet.realms[0].disposeCount()).toBe(1);
  });
});

describe("lỗi khi gắn nhân vật vào cõi đầu tiên", () => {
  it("mountOn ném sau khi nhân vật đã dựng thì failed, onError, dispose cả nhân vật lẫn realm", async () => {
    const rig = buildRig();
    const realmSet = makeRealmFactory();
    const broken = createXianxiaWorld({
      renderer: rig.renderer,
      size: SIZE,
      quality: DIRECT,
      realmFactory: (id, seed) => {
        const realm = realmSet.factory(id, seed);
        realm.scene.add = () => {
          throw new Error("gắn cảnh hỏng");
        };
        return realm;
      },
      resolveRealm: IDENTITY,
      postChainFactory: rig.factory,
      onError: rig.onError,
    });
    await expect(broken.setRealm(choice("tien-canh"))).resolves.toBe("failed");
    expect(rig.onError).toHaveBeenCalledTimes(1);
    expect(made.dragons).toHaveLength(1);
    expect(made.disposedDragons).toBe(1);
    expect(realmSet.realms[0].disposeCount()).toBe(1);
  });
});

describe("cõi mặc định theo sổ cõi", () => {
  function buildDefaultWorld() {
    const rendererSet = makeRenderer();
    const chainSet = makeChainFactory(rendererSet.drawn);
    const onError = vi.fn();
    const world = createXianxiaWorld({ renderer: rendererSet.renderer, size: SIZE, quality: DIRECT, resolveRealm: IDENTITY, postChainFactory: chainSet.factory, onError });
    return { world, onError };
  }

  it("không truyền realmFactory: dựng được tien-canh qua sổ cõi", async () => {
    const rig = buildDefaultWorld();
    await expect(rig.world.setRealm(choice("tien-canh"))).resolves.toBe("applied");
    expect(rig.onError).not.toHaveBeenCalled();
    rig.world.dispose();
  });

  it("không truyền realmFactory: cõi chưa đăng ký thì failed kèm lỗi nêu mã cõi", async () => {
    const rig = buildDefaultWorld();
    await expect(rig.world.setRealm(choice("tran-phap"))).resolves.toBe("failed");
    expect(rig.onError).toHaveBeenCalledWith(expect.objectContaining({ message: "Cõi chưa dựng: tran-phap" }));
    rig.world.dispose();
  });
});

describe("look theo cõi áp vào hậu kỳ", () => {
  it("dựng cõi đầu: chain nhận look của cõi và exposure của renderer khớp look.exposure", async () => {
    const rig = await readyRig({ quality: FILM_QUALITY });
    expect(rig.chains[0].chain.setLook).toHaveBeenLastCalledWith(expect.objectContaining({ grade: FAKE_LOOK.grade, bloomStrength: FAKE_LOOK.bloomStrength, haze: FAKE_LOOK.haze }));
    expect(rig.spy.toneMappingExposure).toBe(FAKE_LOOK.exposure);
  });

  it("renderAt(t) đẩy t tuyệt đối vào chain", async () => {
    const rig = await readyRig({ quality: FILM_QUALITY });
    rig.world.renderAt(6);
    expect(rig.chains[0].chain.setTime).toHaveBeenLastCalledWith(6);
  });

  it("đổi bậc chất lượng dựng lại chain: chain mới nhận look và thời gian hiện tại trước khung đầu", async () => {
    const rig = await readyRig({ quality: FILM_QUALITY });
    rig.world.renderAt(6);
    rig.world.setQuality({ ...FILM_QUALITY, bloomScale: 0.25 });
    const rebuilt = rig.chains[1].chain;
    expect(rebuilt.render).not.toHaveBeenCalled();
    expect(rebuilt.setLook).toHaveBeenLastCalledWith(expect.objectContaining({ grade: FAKE_LOOK.grade, bloomStrength: FAKE_LOOK.bloomStrength, haze: FAKE_LOOK.haze }));
    expect(rebuilt.setTime).toHaveBeenLastCalledWith(6);
  });
});

describe("quay phim theo trạm của cõi", () => {
  it("scene tien-canh + trạm day-bien: dựng cõi tien-canh, camera ở trạm day-bien", async () => {
    const rendererSet = makeRenderer();
    const chainSet = makeChainFactory(rendererSet.drawn);
    const onError = vi.fn();
    const { realmId, choice: filmChoice } = resolveFilmWorldRequest("tien-canh", "day-bien");
    const world = createXianxiaWorld({ renderer: rendererSet.renderer, size: SIZE, quality: DIRECT, resolveRealm: () => realmId, postChainFactory: chainSet.factory, onError });
    await expect(world.setRealm(filmChoice)).resolves.toBe("applied");
    expect(onError).not.toHaveBeenCalled();
    world.renderAt(0);
    const camera = rendererSet.drawn.at(-1)!.camera;
    camera.position.toArray().forEach((value, axis) => expect(Math.abs(value - TIEN_CANH_STATIONS["day-bien"].position[axis])).toBeLessThan(DRIFT_BOUND * 2));
    world.dispose();
  });
});

const START = 10.0083;
const OFFSET_B: Vec3 = [5000, -300, 0];
const OFFSET_C: Vec3 = [-4000, 120, 2500];
const NEAR_STATION = 30;
const SEALED = 0.99;
const MIN_EXPECTED_CORE = 0.05;
const PUFF_COVER_WEIGHT = 0.5;
const FLIGHT_FRAMES = Math.round(TRANSITION_SEC / FRAME_STEP);
const SETTLE_FRAMES = 4;
const MAX_LOOK_STEP_RATIO = 0.14;
const LOOK_TOLERANCE = 1e-9;
const LOOK_A: RealmLook = { ...structuredClone(TIEN_CANH_LOOK), veil: [0.06, 0.09, 0.18], exposure: 1, bloomStrength: 0.36, haze: 0 };
const LOOK_B: RealmLook = {
  veil: [0.55, 0.35, 0.2],
  veilRim: [0.8, 0.6, 0.3],
  keyLight: [0, 1, 0],
  exposure: 0.7,
  grade: { shadowTint: [0.1, 0.1, 0.3], highlightTint: [1, 0.9, 0.7], contrast: 1.2, saturation: 1.3, vignette: 0.5 },
  bloomStrength: 0.8,
  haze: 0.004,
  cast: { dragon: true, phoenix: false },
};
const LOOK_C: RealmLook = { ...structuredClone(LOOK_B), veil: [0.1, 0.4, 0.5], exposure: 1.3, bloomStrength: 0.2, haze: 0, cast: { dragon: true, phoenix: true } };

const gapBetween = (a: ArrayLike<number>, b: ArrayLike<number>): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const stationOf = (key: RealmId, offset: Vec3 = NO_OFFSET): CameraStation => shiftStation(TIEN_CANH_STATIONS[key], offset);

function uniformOf(scene: Scene, meshName: string, uniform: string): unknown {
  const mesh = scene.getObjectByName(meshName) as Mesh | undefined;
  return mesh ? (mesh.material as ShaderMaterial).uniforms[uniform].value : undefined;
}

/**
 * Mức che phủ của các khối mây trong cảnh: lõi đục tính đủ, puff đang được vẽ tính nửa độ hiện dần của khối (mây còn thấy được dù camera đã ra khỏi lõi).
 * Lớn nhất trong các khối; không có khối hiện thì 0.
 */
const coverLevelIn = (scene: Scene): number => {
  let strongest = 0;
  scene.traverse((child) => {
    if (child.name !== "cloud-bank" || !child.visible) return;
    const core = child.getObjectByName("cloud-core") as Mesh;
    const puffs = child.getObjectByName("cloud-puffs") as Mesh;
    const coreLevel = core.visible ? ((core.material as ShaderMaterial).uniforms.uCoreOpacity.value as number) : 0;
    const puffLevel = puffs.visible ? PUFF_COVER_WEIGHT * ((puffs.material as ShaderMaterial).uniforms.uBankOpacity.value as number) : 0;
    strongest = Math.max(strongest, coreLevel, puffLevel);
  });
  return strongest;
};

const coreOpacityIn = (scene: Scene): number => {
  let strongest = Number.NaN;
  scene.traverse((child) => {
    const mesh = child as Mesh;
    if (child.name !== "cloud-core" || !mesh.visible) return;
    strongest = Math.max(Number.isNaN(strongest) ? 0 : strongest, (mesh.material as ShaderMaterial).uniforms.uCoreOpacity.value as number);
  });
  return strongest;
};
const veilIn = (scene: Scene): number[] => (uniformOf(scene, "cloud-puffs", "uVeil") as { toArray(): number[] } | undefined)?.toArray() ?? [];
const bankIn = (scene: Scene): Object3D | undefined => scene.getObjectByName("cloud-bank");

type Frame = { index: number; t: number; u: number; scene: Scene; camera: number[]; exposure: number; core: number; cover: number };

/** Vẽ `count` khung 60 Hz bắt đầu từ khung số `first` (mốc t = START + index/60); `u` tính từ `origin` (mặc định START). */
function playFrames(rig: Rig, span: { first: number; count: number; origin?: number; step?: number }): Frame[] {
  const frames: Frame[] = [];
  for (let index = span.first; index < span.first + span.count; index += 1) {
    const t = START + index * (span.step ?? FRAME_STEP);
    rig.world.renderAt(t);
    const drawn = rig.drawn.at(-1)!;
    frames.push({ index, t, u: (t - (span.origin ?? START)) / TRANSITION_SEC, scene: drawn.scene, camera: drawn.camera.position.toArray(), exposure: rig.spy.toneMappingExposure, core: coreOpacityIn(drawn.scene), cover: coverLevelIn(drawn.scene) });
  }
  return frames;
}

const firstFrameIn = (frames: Frame[], scene: Scene): number => frames.findIndex((frame) => frame.scene === scene);

/** A ở gốc, B và C ở rất xa; gọi `setRealm` sang B nhưng chưa vẽ khung nào của chuyến (khung đầu tiên đặt mốc START). */
async function crossRig(over: Parameters<typeof buildRig>[0] = {}): Promise<Rig> {
  const rig = buildRig({ ...over, factory: { offsets: [NO_OFFSET, OFFSET_B, OFFSET_C], looks: [LOOK_A, LOOK_B, LOOK_C], ...over.factory } });
  await rig.world.setRealm(choice("tien-canh"));
  rig.world.renderAt(START - 1);
  await rig.world.setRealm(choice("thu-cac"));
  return rig;
}

describe("chuyển cảnh khác cõi: chặng và commit cùng khoá u = COMMIT_PROGRESS", () => {
  it("(m) commit ở khung đầu tiên có u ≥ 0,5; camera ở trạm A trước commit, ở trạm B từ commit; lõi mây kín quanh commit", async () => {
    const rig = await crossRig();
    const [a, b] = rig.realms;
    const frames = playFrames(rig, { first: 0, count: FLIGHT_FRAMES + 6 });
    const commit = firstFrameIn(frames, b.scene);
    expect(frames[commit].u).toBeGreaterThanOrEqual(COMMIT_PROGRESS);
    expect(frames[commit - 1].u).toBeLessThan(COMMIT_PROGRESS);
    frames.forEach((frame, index) => {
      const before = index < commit;
      expect(frame.scene).toBe(before ? a.scene : b.scene);
      const station = before ? stationOf("tien-canh") : stationOf("thu-cac", OFFSET_B);
      expect(gapBetween(frame.camera, station.position), `khung ${index}`).toBeLessThanOrEqual(NEAR_STATION);
    });
    expect(frames[commit - 1].core).toBeGreaterThanOrEqual(SEALED);
    expect(frames[commit].core).toBeGreaterThanOrEqual(SEALED);
  });

  it("khối mây thoát cảnh cũ ngay khi cõi cũ dispose và thoát cảnh mới khi hết chuyến", async () => {
    const rig = await crossRig();
    const [a, b] = rig.realms;
    const seenByDispose: Array<Object3D | undefined> = [];
    const originalDispose = a.dispose;
    a.dispose = () => {
      seenByDispose.push(bankIn(a.scene));
      originalDispose();
    };
    playFrames(rig, { first: 0, count: 2 });
    expect(bankIn(a.scene)?.visible).toBe(true);
    playFrames(rig, { first: 2, count: FLIGHT_FRAMES + SETTLE_FRAMES });
    expect(seenByDispose).toEqual([undefined]);
    expect(bankIn(b.scene)).toBeUndefined();
    expect(rig.world.isBusy()).toBe(false);
  });
});

describe("biên dịch trước theo render target của hậu kỳ", () => {
  const previousTarget = { name: "target-cũ" };

  it("(n) postFx bật: mọi lời gọi compileAsync thấy target của chain, target cũ được trả lại, đủ đối tượng, tham số 3 là cảnh mới", async () => {
    const rig = await readyRig({ quality: FILM_QUALITY });
    rig.state.renderTarget = previousTarget;
    rig.compiles.length = 0;
    await rig.world.setRealm(choice("thu-cac"));
    const incoming = rig.realms[1].scene;
    const current = rig.realms[0].scene;
    const compiled = rig.compiles.map((call) => call.object);
    expect(compiled).toEqual(expect.arrayContaining([incoming, current.getObjectByName("dragon"), current.getObjectByName("phoenix"), ...rig.banks.map((bank) => bank.object)]));
    rig.compiles.forEach((call) => {
      expect(call.boundTarget).toBe(rig.chains[0].target);
      expect(call.targetScene).toBe(incoming);
    });
    expect(rig.state.renderTarget).toBe(previousTarget);
  });

  it("(n) postFx tắt: target bind là null, target cũ được trả lại", async () => {
    const rig = await readyRig();
    rig.state.renderTarget = previousTarget;
    rig.compiles.length = 0;
    await rig.world.setRealm(choice("thu-cac"));
    expect(rig.compiles.length).toBeGreaterThan(0);
    rig.compiles.forEach((call) => expect(call.boundTarget).toBeNull());
    expect(rig.state.renderTarget).toBe(previousTarget);
  });

  it("(n) một lời gọi reject (khối mây) thì failed, onError 1 lần, cõi mới dispose 1 lần, vẫn vẽ cõi cũ, target được trả lại", async () => {
    const rig = await readyRig({ quality: FILM_QUALITY });
    const failure = new Error("mây không biên dịch được");
    rig.spy.compileAsync.mockImplementation((object: Object3D, _camera: Camera, targetScene?: Scene) => {
      rig.compiles.push({ object, targetScene, boundTarget: rig.state.renderTarget });
      return object.name === "cloud-bank" ? Promise.reject(failure) : Promise.resolve();
    });
    rig.state.renderTarget = previousTarget;
    await expect(rig.world.setRealm(choice("thu-cac"))).resolves.toBe("failed");
    expect(rig.onError).toHaveBeenCalledTimes(1);
    expect(rig.onError).toHaveBeenCalledWith(failure);
    expect(rig.realms[1].disposeCount()).toBe(1);
    expect(rig.state.renderTarget).toBe(previousTarget);
    rig.world.renderAt(3);
    expect(rig.drawn.at(-1)!.scene).toBe(rig.realms[0].scene);
  });
});

describe("look nội suy trong lõi mây", () => {
  type LookSample = { u: number; exposure: number; bloom: number; contrast: number; haze: number; veil: number[] };

  function sampleLook(rig: Rig, frame: Frame): LookSample {
    const applied = rig.chains[0].chain.setLook.mock.lastCall![0] as RealmLook;
    return { u: frame.u, exposure: frame.exposure, bloom: applied.bloomStrength, contrast: applied.grade.contrast, haze: applied.haze, veil: veilIn(frame.scene) };
  }

  const stepBound = (from: number, to: number): number => MAX_LOOK_STEP_RATIO * Math.abs(to - from) + LOOK_TOLERANCE;
  const isCloseTo = (actual: number, expected: number): boolean => Math.abs(actual - expected) <= LOOK_TOLERANCE;

  it("(o) bằng look A trước LOOK_BLEND.start, bằng look B sau LOOK_BLEND.end, mỗi khung lệch ≤ 0,14·|B − A|", async () => {
    const rig = await crossRig({ quality: FILM_QUALITY });
    const samples: LookSample[] = [];
    for (let index = 0; index < FLIGHT_FRAMES; index += 1) {
      const [frame] = playFrames(rig, { first: index, count: 1 });
      samples.push(sampleLook(rig, frame));
    }
    samples.filter((sample) => sample.u < LOOK_BLEND.start).forEach((sample) => {
      expect(isCloseTo(sample.exposure, LOOK_A.exposure) && isCloseTo(sample.bloom, LOOK_A.bloomStrength)).toBe(true);
      sample.veil.forEach((value, axis) => expect(isCloseTo(value, LOOK_A.veil[axis])).toBe(true));
    });
    samples.filter((sample) => sample.u > LOOK_BLEND.end).forEach((sample) => {
      expect(isCloseTo(sample.exposure, LOOK_B.exposure) && isCloseTo(sample.bloom, LOOK_B.bloomStrength) && isCloseTo(sample.contrast, LOOK_B.grade.contrast)).toBe(true);
      sample.veil.forEach((value, axis) => expect(isCloseTo(value, LOOK_B.veil[axis])).toBe(true));
    });
    samples.slice(1).forEach((sample, index) => {
      const previous = samples[index];
      expect(Math.abs(sample.exposure - previous.exposure)).toBeLessThanOrEqual(stepBound(LOOK_A.exposure, LOOK_B.exposure));
      expect(Math.abs(sample.bloom - previous.bloom)).toBeLessThanOrEqual(stepBound(LOOK_A.bloomStrength, LOOK_B.bloomStrength));
      expect(Math.abs(sample.contrast - previous.contrast)).toBeLessThanOrEqual(stepBound(LOOK_A.grade.contrast, LOOK_B.grade.contrast));
      expect(Math.abs(sample.haze - previous.haze)).toBeLessThanOrEqual(stepBound(LOOK_A.haze, LOOK_B.haze));
      sample.veil.forEach((value, axis) => expect(Math.abs(value - previous.veil[axis])).toBeLessThanOrEqual(stepBound(LOOK_A.veil[axis], LOOK_B.veil[axis])));
    });
    expect(samples.some((sample) => !isCloseTo(sample.exposure, LOOK_A.exposure) && !isCloseTo(sample.exposure, LOOK_B.exposure))).toBe(true);
  });

  it("(o) chain dựng lại giữa chuyến nhận look đang nội suy", async () => {
    const rig = await crossRig({ quality: FILM_QUALITY });
    const frames = playFrames(rig, { first: 0, count: 40 });
    rig.setPixelRatio(1);
    rig.world.resize({ width: 800, height: 400 });
    const rebuilt = rig.chains[1].chain.setLook.mock.lastCall![0] as RealmLook;
    const weight = lookBlend(frames.at(-1)!.u);
    expect(weight).toBeGreaterThan(0);
    expect(weight).toBeLessThan(1);
    expect(rebuilt.bloomStrength).toBeCloseTo(LOOK_A.bloomStrength + (LOOK_B.bloomStrength - LOOK_A.bloomStrength) * weight, 9);
  });

  it("(o2) mọi cặp look của các cõi trong sổ: chuyến giả 60 Hz lệch exposure và màu veil mỗi khung ≤ 0,06", () => {
    const registered = (["tien-canh", "day-bien", "thu-cac", "bien-may", "tran-phap", "dung-nham"] as const).filter(hasRealm);
    const looks = registered.map((id) => {
      const realm = createRealm(id, 0);
      const look = structuredClone(realm.look);
      realm.dispose();
      return look;
    });
    const maxStep = 0.06;
    for (const from of looks) {
      for (const to of looks) {
        const scratch = structuredClone(from);
        let previous = structuredClone(from);
        for (let frame = 1; frame <= FLIGHT_FRAMES; frame += 1) {
          mixLook(from, to, lookBlend(frame / FLIGHT_FRAMES), scratch);
          expect(Math.abs(scratch.exposure - previous.exposure)).toBeLessThanOrEqual(maxStep);
          scratch.veil.forEach((value, axis) => expect(Math.abs(value - previous.veil[axis])).toBeLessThanOrEqual(maxStep));
          previous = structuredClone(scratch);
        }
      }
    }
  });
});

describe("nhân vật theo chặng", () => {
  const pathA = pathFor(0);
  const pathB = pathFor(1);

  it("(p) trước commit giữ đường cõi A, từ commit trên đường cõi B, liên tục trong từng chặng, actor sang cảnh B tại commit", async () => {
    const rig = await crossRig();
    const [a, b] = rig.realms;
    const dragon = made.dragons[0];
    const trace: Array<{ committed: boolean; head: number[] }> = [];
    for (let index = 0; index < FLIGHT_FRAMES + SETTLE_FRAMES; index += 1) {
      const [frame] = playFrames(rig, { first: index, count: 1 });
      const committed = frame.scene === b.scene;
      if (!committed) expect(b.actorPathsFor).not.toHaveBeenCalled();
      expect(gapBetween(dragon.headPosition(), flightPoint(committed ? pathB : pathA, frame.t))).toBeLessThan(POSITION_TOLERANCE);
      expect(dragon.object.parent).toBe(committed ? b.scene : a.scene);
      trace.push({ committed, head: dragon.headPosition() });
    }
    expect(b.actorPathsFor).toHaveBeenCalledTimes(1);
    expect(b.actorPathsFor).toHaveBeenCalledWith("thu-cac", "film");
    trace.slice(1).forEach((current, index) => {
      if (current.committed === trace[index].committed) expect(gapBetween(current.head, trace[index].head)).toBeLessThan((2 * pathA.speed) / 60);
    });
  });

  it("(p) cõi B không có phượng: ẩn từ commit mà vẫn update; sang cõi C có phượng thì hiện lại", async () => {
    const rig = await crossRig();
    const phoenix = made.phoenixes[0];
    const update = vi.spyOn(phoenix, "update");
    const visible: boolean[] = [];
    for (let index = 0; index < FLIGHT_FRAMES + SETTLE_FRAMES; index += 1) {
      playFrames(rig, { first: index, count: 1 });
      visible.push(phoenix.object.visible);
    }
    const commit = visible.indexOf(false);
    expect(commit).toBeGreaterThan(0);
    expect(visible.slice(0, commit).every(Boolean)).toBe(true);
    expect(visible.slice(commit).every((value) => !value)).toBe(true);
    expect(update).toHaveBeenCalledTimes(visible.length);
    await rig.world.setRealm(choice("bien-may"));
    const second = FLIGHT_FRAMES + SETTLE_FRAMES + 2;
    const restored: boolean[] = [];
    for (let index = second; index < second + FLIGHT_FRAMES + SETTLE_FRAMES; index += 1) {
      playFrames(rig, { first: index, count: 1, origin: START + second * FRAME_STEP });
      restored.push(phoenix.object.visible);
    }
    expect(restored[0]).toBe(false);
    expect(restored.at(-1)).toBe(true);
  });
});

describe("cùng cõi, khác trạm: một khối mây ở đỉnh đường bay", () => {
  it("(q) không đổi cảnh, đúng một khối mây ở đỉnh cameraFlight(from, to, 0,5), gỡ khi hết chuyến", async () => {
    const rig = await readyRig({ resolveRealm: (id) => (id === "day-bien" ? "tien-canh" : id) });
    rig.world.renderAt(START - 1);
    await rig.world.setRealm(choice("day-bien"));
    rig.world.renderAt(START);
    const scene = rig.realms[0].scene;
    const banks: Object3D[] = [];
    scene.traverse((child) => child.name === "cloud-bank" && banks.push(child));
    expect(banks).toHaveLength(1);
    expect(banks[0].visible).toBe(true);
    const from = cameraDrift(stationOf("tien-canh"), START, false);
    const to = cameraDrift(stationOf("day-bien"), START + TRANSITION_SEC, false);
    expect(gapBetween(banks[0].position.toArray(), cameraFlight(from, to, 0.5).position)).toBeLessThan(POSITION_TOLERANCE);
    rig.world.renderAt(START + TRANSITION_SEC);
    expect(bankIn(scene)).toBeUndefined();
    expect(rig.realms).toHaveLength(1);
  });
});

describe("vòng cõi và dispose", () => {
  it("(r) A→B→C→D→E→F→A: mỗi cõi cũ dispose đúng 1 lần; world.dispose giải phóng cõi cuối, actor, chain, hai khối mây, tài sản dùng chung mỗi thứ 1 lần", async () => {
    const rig = await readyRig({ quality: FILM_QUALITY });
    const cycle: RealmId[] = ["day-bien", "thu-cac", "bien-may", "tran-phap", "dung-nham", "tien-canh"];
    let t = 1;
    for (const id of cycle) {
      await rig.world.setRealm(choice(id));
      rig.world.renderAt(t);
      rig.world.renderAt(t + TRANSITION_SEC + 0.01);
      expect(rig.world.isBusy()).toBe(false);
      t += 3;
    }
    expect(rig.realms).toHaveLength(7);
    rig.realms.slice(0, 6).forEach((realm) => expect(realm.disposeCount()).toBe(1));
    expect(rig.realms[6].disposeCount()).toBe(0);
    const actorDispose = vi.spyOn(made.dragons[0], "dispose");
    const bankDisposes = rig.banks.map((bank) => vi.spyOn(bank, "dispose"));
    rig.world.dispose();
    rig.realms.forEach((realm) => expect(realm.disposeCount()).toBe(1));
    expect(actorDispose).toHaveBeenCalledTimes(1);
    expect(rig.chains[0].chain.dispose).toHaveBeenCalledTimes(1);
    bankDisposes.forEach((spy) => expect(spy).toHaveBeenCalledTimes(1));
    expect(releaseSharedAssets).toHaveBeenCalledTimes(1);
  });

  it("setQuality áp mật độ hạt vào cả hai khối mây", async () => {
    const rig = await readyRig();
    rig.world.setQuality({ ...DIRECT, particleDensity: 0.5 });
    rig.banks.forEach((bank) => expect((bank.object.getObjectByName("cloud-puffs") as unknown as { count: number }).count).toBe(70));
  });
});

describe("gọi dồn khi đang chuyển cảnh khác cõi", () => {
  const LOOK_STEP_SLACK = 0.05;
  const BEFORE_COMMIT_FRAMES = 22;
  const ENTERED_BLEND_FRAMES = 33;
  const JUST_AFTER_COMMIT_FRAMES = 38;

  it("(s) A→B, tại u ≈ 0,3 gọi C: B dispose 1 lần và không bao giờ được vẽ, mốc không reset, commit sang C ở u ≥ 0,5 tính từ mốc cũ, lõi kín", async () => {
    const rig = await crossRig();
    const [a, b] = rig.realms;
    playFrames(rig, { first: 0, count: BEFORE_COMMIT_FRAMES });
    await rig.world.setRealm(choice("bien-may"));
    const c = rig.realms[2];
    const frames = playFrames(rig, { first: BEFORE_COMMIT_FRAMES, count: FLIGHT_FRAMES + SETTLE_FRAMES - BEFORE_COMMIT_FRAMES });
    expect(rig.drawn.some((drawn) => drawn.scene === b.scene)).toBe(false);
    expect(b.disposeCount()).toBe(1);
    const commit = firstFrameIn(frames, c.scene);
    expect(frames[commit].u).toBeGreaterThanOrEqual(COMMIT_PROGRESS);
    expect(frames[commit - 1].u).toBeLessThan(COMMIT_PROGRESS);
    expect(frames[commit].core).toBeGreaterThanOrEqual(SEALED);
    frames.slice(commit).forEach((frame) => expect(gapBetween(frame.camera, stationOf("bien-may", OFFSET_C).position)).toBeLessThanOrEqual(NEAR_STATION));
    expect([a.disposeCount(), c.disposeCount()]).toEqual([1, 0]);
    expect(rig.world.isBusy()).toBe(false);
  });

  it("(s) gọi dồn khi u ∈ [0,42; 0,5): look không nhảy rồi nội suy từ look đang áp tới look của C", async () => {
    const rig = await crossRig({ quality: FILM_QUALITY });
    const before = playFrames(rig, { first: 0, count: ENTERED_BLEND_FRAMES });
    const applied = before.at(-1)!.exposure;
    expect(before.at(-1)!.u).toBeGreaterThanOrEqual(LOOK_BLEND.start);
    expect(before.at(-1)!.u).toBeLessThan(COMMIT_PROGRESS);
    expect(applied).toBeLessThan(LOOK_A.exposure);
    expect(applied).toBeGreaterThan(LOOK_B.exposure);
    await rig.world.setRealm(choice("bien-may"));
    const after = playFrames(rig, { first: ENTERED_BLEND_FRAMES, count: FLIGHT_FRAMES + SETTLE_FRAMES - ENTERED_BLEND_FRAMES });
    const exposures = [applied, ...after.map((frame) => frame.exposure)];
    const span = Math.max(Math.abs(LOOK_C.exposure - applied), Math.abs(LOOK_B.exposure - LOOK_A.exposure));
    exposures.slice(1).forEach((value, index) => expect(Math.abs(value - exposures[index])).toBeLessThanOrEqual(2 * MAX_LOOK_STEP_RATIO * span + LOOK_STEP_SLACK));
    expect(Math.abs(exposures.at(-1)! - LOOK_C.exposure)).toBeLessThanOrEqual(LOOK_TOLERANCE);
  });

  it("(s) đích mới là trạm khác của chính cõi B: cùng instance, không dispose B, commit sang B ở trạm mới", async () => {
    const rig = await crossRig({ resolveRealm: (id) => (id === "bien-may" ? "thu-cac" : id) });
    const [a, b] = rig.realms;
    playFrames(rig, { first: 0, count: BEFORE_COMMIT_FRAMES });
    await rig.world.setRealm(choice("bien-may"));
    const frames = playFrames(rig, { first: BEFORE_COMMIT_FRAMES, count: FLIGHT_FRAMES + SETTLE_FRAMES - BEFORE_COMMIT_FRAMES });
    expect(rig.realms).toHaveLength(2);
    expect(b.disposeCount()).toBe(0);
    expect(a.disposeCount()).toBe(1);
    expect(frames.at(-1)!.scene).toBe(b.scene);
    expect(frames[firstFrameIn(frames, b.scene)].core).toBeGreaterThanOrEqual(SEALED);
    expect(b.actorPathsFor).toHaveBeenLastCalledWith("bien-may", "film");
    expect(gapBetween(frames.at(-1)!.camera, stationOf("bien-may", OFFSET_B).position)).toBeLessThanOrEqual(NEAR_STATION);
  });

  it("(s) dispose world giữa chuyến sau khi đổi sang trạm khác của B: A và B mỗi cõi dispose đúng 1 lần", async () => {
    const rig = await crossRig({ resolveRealm: (id) => (id === "bien-may" ? "thu-cac" : id) });
    const [a, b] = rig.realms;
    playFrames(rig, { first: 0, count: BEFORE_COMMIT_FRAMES });
    await rig.world.setRealm(choice("bien-may"));
    playFrames(rig, { first: BEFORE_COMMIT_FRAMES, count: 2 });
    rig.world.dispose();
    expect([a.disposeCount(), b.disposeCount()]).toEqual([1, 1]);
  });

  it("(s2) A→B đã commit, gọi C (cõi khác): chuyến mới từ tư thế hiện tại, không khung nào vẽ cảnh rỗng, lõi kín ở commit mới, look không nhảy", async () => {
    const rig = await crossRig({ quality: FILM_QUALITY });
    const first = playFrames(rig, { first: 0, count: JUST_AFTER_COMMIT_FRAMES });
    const [a, b] = rig.realms;
    expect(first.at(-1)!.scene).toBe(b.scene);
    expect(first.at(-1)!.u).toBeGreaterThan(COMMIT_PROGRESS);
    expect(first.at(-1)!.u).toBeLessThan(LOOK_BLEND.end);
    await rig.world.setRealm(choice("bien-may"));
    const origin = START + JUST_AFTER_COMMIT_FRAMES * FRAME_STEP;
    const second = playFrames(rig, { first: JUST_AFTER_COMMIT_FRAMES, count: FLIGHT_FRAMES + SETTLE_FRAMES, origin });
    const c = rig.realms[2];
    const all = [...first, ...second];
    expect(all.every((frame) => [a.scene, b.scene, c.scene].includes(frame.scene))).toBe(true);
    expect(second[0].scene).toBe(b.scene);
    const commit = firstFrameIn(second, c.scene);
    expect(second[commit].u).toBeGreaterThanOrEqual(COMMIT_PROGRESS);
    expect(second[commit - 1].u).toBeLessThan(COMMIT_PROGRESS);
    expect(second[commit].core).toBeGreaterThanOrEqual(SEALED);
    expect(b.disposeCount()).toBe(1);
    const exposures = all.map((frame) => frame.exposure);
    const span = Math.max(...exposures) - Math.min(...exposures);
    exposures.slice(1).forEach((value, index) => expect(Math.abs(value - exposures[index])).toBeLessThanOrEqual(2 * MAX_LOOK_STEP_RATIO * span + LOOK_STEP_SLACK));
    expect(gapBetween(second.at(-1)!.camera, stationOf("bien-may", OFFSET_C).position)).toBeLessThanOrEqual(NEAR_STATION);
  });
});

describe("gọi dồn khi camera đang trong lõi mây giữ độ phủ liên tục", () => {
  /** Camera tự bay ra khỏi lõi làm lõi giảm nhanh nhưng puff của khối còn đó (mức che phủ giảm ≤ ~0,5 mỗi khung 60 Hz); cắt đột ngột (bug) giảm 1. */
  const MAX_CORE_DROP_PER_FRAME = 0.6;
  const FRAMES_AFTER_CALL = 24;
  const AT_APEX_FRAMES = 36;

  /** Mức che phủ (lõi + puff) mỗi khung. */
  const coreTrace = (frames: Frame[]): number[] => frames.map((frame) => frame.cover);

  const expectNoSuddenDrop = (trace: number[]): void => {
    trace.slice(1).forEach((value, index) => expect(value, `khung ${index + 1}`).toBeGreaterThanOrEqual(trace[index] - MAX_CORE_DROP_PER_FRAME));
  };

  it("(s2) A→B đã commit lúc lõi = 1, gọi cõi C: độ phủ lõi các khung kế tiếp không tụt quá ngưỡng mỗi khung", async () => {
    const rig = await crossRig();
    const first = playFrames(rig, { first: 0, count: 38 });
    expect(first.at(-1)!.core).toBeGreaterThanOrEqual(SEALED);
    await rig.world.setRealm(choice("bien-may"));
    const after = playFrames(rig, { first: 38, count: FRAMES_AFTER_CALL, origin: START + 38 * FRAME_STEP });
    expectNoSuddenDrop(coreTrace([first.at(-1)!, ...after]));
    expect(after.every((frame) => frame.scene !== undefined)).toBe(true);
  });

  it("bấm hai trạm liên tiếp cùng cõi khi camera ở đỉnh đường bay (lõi = 1): độ phủ lõi không tụt đột ngột", async () => {
    const rig = buildRig({ resolveRealm: (id) => (id === "day-bien" || id === "thu-cac" ? "tien-canh" : id) });
    await rig.world.setRealm(choice("tien-canh"));
    rig.world.renderAt(START - 1);
    await rig.world.setRealm(choice("day-bien"));
    const first = playFrames(rig, { first: 0, count: AT_APEX_FRAMES });
    expect(first.at(-1)!.core).toBeGreaterThanOrEqual(SEALED);
    await rig.world.setRealm(choice("thu-cac"));
    const after = playFrames(rig, { first: AT_APEX_FRAMES, count: FRAMES_AFTER_CALL, origin: START + AT_APEX_FRAMES * FRAME_STEP });
    expectNoSuddenDrop(coreTrace([first.at(-1)!, ...after]));
  });

  it("(s) A→B chưa commit, gọi lại một trạm cùng cõi A khi lõi mây cõi cũ đang bao camera: độ phủ không tụt đột ngột", async () => {
    const rig = buildRig({ resolveRealm: (id) => (id === "day-bien" ? "tien-canh" : id) });
    await rig.world.setRealm(choice("tien-canh"));
    rig.world.renderAt(START - 1);
    await rig.world.setRealm(choice("thu-cac"));
    const first = playFrames(rig, { first: 0, count: 34 });
    expect(first.at(-1)!.core).toBeGreaterThanOrEqual(SEALED);
    await rig.world.setRealm(choice("day-bien"));
    const after = playFrames(rig, { first: 34, count: FRAMES_AFTER_CALL, origin: START + 34 * FRAME_STEP });
    expectNoSuddenDrop(coreTrace([first.at(-1)!, ...after]));
  });
});

describe("commit và look khi khung nhảy qua hết chuyến", () => {
  it("F4: một khung vượt quá cuối chuyến vẫn áp look đích (exposure và hậu kỳ)", async () => {
    const rig = await crossRig({ quality: FILM_QUALITY });
    rig.world.renderAt(START);
    rig.world.renderAt(START + 10 * TRANSITION_SEC);
    expect(rig.world.isBusy()).toBe(false);
    expect(Math.abs(rig.spy.toneMappingExposure - LOOK_B.exposure)).toBeLessThanOrEqual(LOOK_TOLERANCE);
    const applied = rig.chains[0].chain.setLook.mock.lastCall![0] as RealmLook;
    expect(applied.bloomStrength).toBeCloseTo(LOOK_B.bloomStrength, 12);
  });
});

describe("look chuyển êm ở nhịp phim 25 Hz và web 60 Hz (qua world)", () => {
  const STEP_BY_RATE = [
    { hz: 60, step: 1 / 60, maxStepRatio: 0.14 },
    { hz: 25, step: 1 / 25, maxStepRatio: 0.32 },
  ] as const;
  const REGISTERED_STEP_LIMIT = 0.06;

  it.each(STEP_BY_RATE)("(o2) $hz Hz: look hai cõi giả lệch xa đổi không quá ngưỡng theo nhịp mỗi khung", async ({ step, maxStepRatio }) => {
    const rig = await crossRig({ quality: FILM_QUALITY });
    const frames = playFrames(rig, { first: 0, count: Math.round(TRANSITION_SEC / step) + 2, step });
    const exposures = frames.map((frame) => frame.exposure);
    exposures.slice(1).forEach((value, index) => expect(Math.abs(value - exposures[index])).toBeLessThanOrEqual(maxStepRatio * Math.abs(LOOK_B.exposure - LOOK_A.exposure) + LOOK_TOLERANCE));
    expect(Math.abs(exposures.at(-1)! - LOOK_B.exposure)).toBeLessThanOrEqual(LOOK_TOLERANCE);
  });

  it.each(STEP_BY_RATE)("(o2) $hz Hz: mọi cặp look của các cõi trong sổ lệch exposure mỗi khung ≤ 0,06", async ({ step }) => {
    const registered = (["tien-canh", "day-bien", "thu-cac", "bien-may", "tran-phap", "dung-nham"] as const).filter(hasRealm);
    const looks = registered.map((id) => {
      const realm = createRealm(id, 0);
      const look = structuredClone(realm.look);
      realm.dispose();
      return look;
    });
    for (const from of looks) {
      for (const to of looks) {
        const rig = await crossRig({ quality: FILM_QUALITY, factory: { looks: [from, to, to] } });
        const exposures = playFrames(rig, { first: 0, count: Math.round(TRANSITION_SEC / step) + 2, step }).map((frame) => frame.exposure);
        exposures.slice(1).forEach((value, index) => expect(Math.abs(value - exposures[index])).toBeLessThanOrEqual(REGISTERED_STEP_LIMIT));
        rig.world.dispose();
      }
    }
  });
});

describe("mây không bật ra ở khung đầu chuyến với mọi cặp trạm của Tiên cảnh", () => {
  const STATION_KEYS = Object.keys(TIEN_CANH_STATIONS) as RealmId[];
  const MAX_FIRST_FRAME_COVER = 0.05;
  const MAX_COVER_STEP = 0.6;
  const PAIRS = STATION_KEYS.flatMap((from) => STATION_KEYS.filter((to) => to !== from).map((to) => [from, to] as const));

  function expectSmoothFromZero(frames: Frame[]): void {
    expect(frames[0].cover).toBeLessThanOrEqual(MAX_FIRST_FRAME_COVER);
    frames.slice(1).forEach((frame, index) => expect(Math.abs(frame.cover - frames[index].cover), `khung ${index + 1}`).toBeLessThanOrEqual(MAX_COVER_STEP));
  }

  it.each(PAIRS)("cùng cõi %s → %s: khung 0 không có mây, độ phủ không nhảy quá ngưỡng mỗi khung", async (from, to) => {
    const rig = buildRig({ resolveRealm: () => "tien-canh" });
    await rig.world.setRealm(choice(from));
    rig.world.renderAt(START - 1);
    await rig.world.setRealm(choice(to));
    expectSmoothFromZero(playFrames(rig, { first: 0, count: FLIGHT_FRAMES + SETTLE_FRAMES }));
  });

  it.each(PAIRS)("khác cõi %s → %s: khung 0 không có mây, độ phủ không nhảy, lõi kín ở commit", async (from, to) => {
    const rig = buildRig({ factory: { offsets: [NO_OFFSET, OFFSET_B] } });
    await rig.world.setRealm(choice(from));
    rig.world.renderAt(START - 1);
    await rig.world.setRealm(choice(to));
    const frames = playFrames(rig, { first: 0, count: FLIGHT_FRAMES + SETTLE_FRAMES });
    expectSmoothFromZero(frames);
    const commit = firstFrameIn(frames, rig.realms[1].scene);
    expect(frames[commit].core).toBeGreaterThanOrEqual(SEALED);
    expect(frames[commit - 1].core).toBeGreaterThanOrEqual(SEALED);
  });
});

describe("khối mây giữ tại chỗ không còn trong cảnh lúc cõi cũ dispose", () => {
  it("(s2) A→B đã commit lúc lõi = 1, gọi C: khi B dispose, B.scene không còn cloud-bank nào", async () => {
    const rig = await crossRig();
    playFrames(rig, { first: 0, count: 38 });
    const [, b] = rig.realms;
    const seenByDispose: Array<Object3D | undefined> = [];
    const originalDispose = b.dispose;
    b.dispose = () => {
      seenByDispose.push(bankIn(b.scene));
      originalDispose();
    };
    await rig.world.setRealm(choice("bien-may"));
    playFrames(rig, { first: 38, count: FLIGHT_FRAMES + SETTLE_FRAMES, origin: START + 38 * FRAME_STEP });
    expect(seenByDispose).toEqual([undefined]);
  });
});

/** Độ hiện của một khối trong cảnh: cha, mức lớn nhất của puff/lõi đang vẽ, độ đục uniform của puff và vị trí. */
type BankView = { parent: Object3D | null; level: number; puffUniform: number; coreUniform: number; position: Vec3 };

function viewOf(bank: CloudBank): BankView {
  const { object } = bank;
  const puffs = object.getObjectByName("cloud-puffs") as Mesh;
  const core = object.getObjectByName("cloud-core") as Mesh;
  const puffUniform = (puffs.material as ShaderMaterial).uniforms.uBankOpacity.value as number;
  const puffLevel = puffs.visible ? puffUniform : 0;
  const coreLevel = core.visible ? ((core.material as ShaderMaterial).uniforms.uCoreOpacity.value as number) : 0;
  const isShown = object.visible && object.parent !== null;
  return { parent: object.parent, level: isShown ? Math.max(puffLevel, coreLevel) : 0, puffUniform: isShown ? puffUniform : 0, coreUniform: isShown ? coreLevel : 0, position: object.position.toArray() };
}

describe("mây mờ dần về 0 ở cuối chuyến với mọi cặp trạm của Tiên cảnh", () => {
  const STATION_KEYS = Object.keys(TIEN_CANH_STATIONS) as RealmId[];
  /** Độ đục puff ở khung cuối còn khối mây trong cảnh: dưới 5% (mức coi là không thấy), nên khung kế tiếp gỡ khối không làm người xem thấy mây biến mất. */
  const MAX_LAST_PUFF_LEVEL = 0.05;
  /** Độ đục puff của một khối tụt tối đa mỗi khung 60 Hz (đo tự nhiên khi mờ cuối chuyến: ≈ 0,09; ngưỡng ≈ 2× số đo; đầu chuyến chỉ tăng). */
  const MAX_PUFF_DROP = 0.2;
  const PAIRS = STATION_KEYS.flatMap((from) => STATION_KEYS.filter((to) => to !== from).map((to) => [from, to] as const));

  function expectFadesOut(rig: Rig): void {
    const { banks } = rig;
    let previous = banks.map(viewOf);
    let lastLevel = 0;
    for (let index = 0; index < FLIGHT_FRAMES + SETTLE_FRAMES; index += 1) {
      rig.world.renderAt(START + index * FRAME_STEP);
      const views = banks.map(viewOf);
      views.forEach((view, bank) => expect(previous[bank].puffUniform - view.puffUniform, `khung ${index}, khối ${bank}`).toBeLessThanOrEqual(MAX_PUFF_DROP));
      if (views.some((view) => view.level > 0)) lastLevel = Math.max(...views.map((view) => view.level));
      previous = views;
    }
    expect(lastLevel, "độ hiện ở khung cuối còn khối mây").toBeLessThanOrEqual(MAX_LAST_PUFF_LEVEL);
  }

  it.each(PAIRS)("cùng cõi %s → %s: mờ dần về 0 trước khi gỡ khối, không tụt đột ngột", async (from, to) => {
    const rig = buildRig({ resolveRealm: () => "tien-canh" });
    await rig.world.setRealm(choice(from));
    rig.world.renderAt(START - 1);
    await rig.world.setRealm(choice(to));
    expectFadesOut(rig);
  });

  it.each(PAIRS)("khác cõi %s → %s: mờ dần về 0 trước khi gỡ khối, không tụt đột ngột", async (from, to) => {
    const rig = buildRig({ factory: { offsets: [NO_OFFSET, OFFSET_B] } });
    await rig.world.setRealm(choice(from));
    rig.world.renderAt(START - 1);
    await rig.world.setRealm(choice(to));
    expectFadesOut(rig);
  });
});

/** Tỉ lệ độ đục lõi đã đặt trên độ đục lõi theo khoảng cách camera–tâm khối: 1 khi lõi chỉ theo camera, < 1 khi khối đang mờ đi vì lý do khác; null khi camera ngoài lõi (không xác định). */
function coreShare(view: BankView, camera: PerspectiveCamera): number | null {
  const expected = coreOpacity(camera.position.distanceTo(new Vector3(...view.position)));
  return view.parent && expected >= MIN_EXPECTED_CORE ? view.coreUniform / expected : null;
}

describe("gọi dồn ngẫu nhiên: không khối mây nào bị gỡ hay dời khi còn thấy", () => {
  const SEQUENCES = 200;
  const RATES = [60, 25] as const;
  const STATION_KEYS = Object.keys(TIEN_CANH_STATIONS) as RealmId[];
  const FAR_CLOUD_OFFSETS: readonly Vec3[] = [NO_OFFSET, OFFSET_B, OFFSET_C, [3000, 200, -4000], [-6000, 0, 1500], [800, -100, 7000], [-2500, 300, -5200]];
  const CALLS = { min: 2, max: 4 } as const;
  const CALL_GAP_SEC = { min: 0.1, max: 1.1 } as const;
  const SETTLE_SEC = 1.4;
  /** Khối có độ hiện dưới mức này coi như không thấy (đủ nhỏ để gỡ không lộ). */
  const INVISIBLE = 0.05;
  /** Độ đục puff của một khối tụt tối đa mỗi khung (đo: nghỉ hưu 0,13 ở 25 Hz, 0,06 ở 60 Hz; ngưỡng ≈ 1,5× số đo; mức tăng đã có test đầu chuyến). */
  const MAX_LEVEL_DROP = 0.2;
  /** Tỉ lệ lõi/lõi-theo-camera đổi tối đa mỗi khung (nghỉ hưu 0,13 ở 25 Hz, 0,06 ở 60 Hz; ngưỡng như độ tụt puff). Bản thân độ đục lõi nhảy 0 ↔ 1 trong một khung khi camera lao qua bán kính lõi nên không đo trực tiếp được. */
  const MAX_CORE_SHARE_STEP = 0.2;
  const REALM_OF_STATION = (id: RealmId): RealmId => (STATION_KEYS.indexOf(id) < STATION_KEYS.length / 2 ? STATION_KEYS[0] : STATION_KEYS.at(-1)!);

  async function runSequence(seed: number, rate: number): Promise<void> {
    const random = createRandom(seed);
    const step = 1 / rate;
    const rig = buildRig({ resolveRealm: REALM_OF_STATION, factory: { offsets: FAR_CLOUD_OFFSETS } });
    const { banks } = rig;
    const pick = (): RealmId => STATION_KEYS[Math.floor(random() * STATION_KEYS.length)];
    await rig.world.setRealm(choice(pick()));
    rig.world.renderAt(START - 1);
    const callCount = CALLS.min + Math.floor(random() * (CALLS.max - CALLS.min + 1));
    const callTimes: number[] = [];
    let callAt = START + random() * CALL_GAP_SEC.max;
    for (let call = 0; call < callCount; call += 1) {
      callTimes.push(callAt);
      callAt += CALL_GAP_SEC.min + random() * (CALL_GAP_SEC.max - CALL_GAP_SEC.min);
    }
    const endSec = callTimes.at(-1)! + TRANSITION_SEC + SETTLE_SEC;
    let previousViews = banks.map(viewOf);
    let previousScene: Scene | null = null;
    let previousCamera = new PerspectiveCamera();
    let previousCore = 0;
    for (let frame = 0; START + frame * step <= endSec; frame += 1) {
      const t = START + frame * step;
      while (callTimes.length && callTimes[0] <= t) {
        callTimes.shift();
        await rig.world.setRealm(choice(pick()));
      }
      rig.world.renderAt(t);
      const drawn = rig.drawn.at(-1)!;
      const where = `seed ${seed}, ${rate} Hz, khung ${frame} (t=${(t - START).toFixed(3)})`;
      expect(
        rig.realms.some((realm) => realm.scene === drawn.scene),
        `${where}: vẽ cảnh rỗng`,
      ).toBe(true);
      const views = banks.map(viewOf);
      views.forEach((view, index) => {
        const before = previousViews[index];
        if (!before.parent || before.level <= INVISIBLE || drawn.scene !== before.parent) return;
        expect(view.parent, `${where}: khối ${index} bị gỡ khi độ hiện ${before.level.toFixed(2)}`).toBe(before.parent);
        expect(view.position, `${where}: khối ${index} bị dời khi độ hiện ${before.level.toFixed(2)}`).toEqual(before.position);
      });
      const core = Math.max(0, coreOpacityIn(drawn.scene) || 0);
      views.forEach((view, index) => {
        if (!previousViews[index].parent || previousViews[index].parent !== drawn.scene || view.parent !== drawn.scene) return;
        expect(previousViews[index].puffUniform - view.puffUniform, `${where}: độ đục puff khối ${index} tụt ${previousViews[index].puffUniform.toFixed(2)} → ${view.puffUniform.toFixed(2)}`).toBeLessThanOrEqual(MAX_LEVEL_DROP);
        const share = coreShare(view, drawn.camera);
        const previousShare = coreShare(previousViews[index], previousCamera);
        if (share !== null && previousShare !== null) expect(Math.abs(share - previousShare), `${where}: lõi khối ${index} đổi tỉ lệ ${previousShare.toFixed(2)} → ${share.toFixed(2)} so với vị trí camera`).toBeLessThanOrEqual(MAX_CORE_SHARE_STEP);
      });
      if (previousScene && previousScene !== drawn.scene) {
        expect(core, `${where}: lõi ở khung commit`).toBeGreaterThanOrEqual(SEALED);
        expect(previousCore, `${where}: lõi ở khung trước commit`).toBeGreaterThanOrEqual(SEALED);
      }
      previousViews = views;
      previousScene = drawn.scene;
      previousCamera = drawn.camera.clone();
      previousCore = core;
    }
    banks.forEach((bank, index) => {
      expect(bank.object.parent, `seed ${seed}, ${rate} Hz: khối ${index} còn trong cảnh cuối chuỗi`).toBeNull();
      expect(bank.object.visible, `seed ${seed}, ${rate} Hz: khối ${index} còn hiện cuối chuỗi`).toBe(false);
    });
  }

  for (const rate of RATES) {
    it.each(Array.from({ length: SEQUENCES }, (_, seed) => seed))(`chuỗi ngẫu nhiên %i ở ${rate} Hz`, (seed) => runSequence(seed, rate));
  }
});

describe("pool khối mây cạn do gọi dồn liên tiếp: chuyến khác cõi vẫn được che kín ở commit", () => {
  const LOCAL_STATIONS: readonly RealmId[] = ["tien-canh", "day-bien", "thu-cac", "tien-canh", "day-bien", "thu-cac", "tien-canh"];
  const CALL_GAP_SEC = 0.12;

  it.each([60, 25])("%i Hz: 7 lời gọi cách %f s rồi một chuyến khác cõi", async (rate) => {
    const step = 1 / rate;
    const rig = buildRig({ resolveRealm: (id) => (id === "dung-nham" ? id : "tien-canh"), factory: { offsets: [NO_OFFSET, OFFSET_B] } });
    await rig.world.setRealm(choice("tien-canh"));
    rig.world.renderAt(START - 1);
    const calls = [...LOCAL_STATIONS, "dung-nham" as RealmId];
    let previousScene: Scene | null = null;
    let previousCore = 0;
    let commits = 0;
    for (let frame = 0; START + frame * step <= START + calls.length * CALL_GAP_SEC + TRANSITION_SEC + 1; frame += 1) {
      const t = START + frame * step;
      while (calls.length && START + (LOCAL_STATIONS.length + 1 - calls.length) * CALL_GAP_SEC <= t) await rig.world.setRealm(choice(calls.shift()!));
      rig.world.renderAt(t);
      const drawn = rig.drawn.at(-1)!;
      const core = Math.max(0, coreOpacityIn(drawn.scene) || 0);
      if (previousScene && previousScene !== drawn.scene) {
        commits += 1;
        expect(core, `khung ${frame}: lõi ở khung commit`).toBeGreaterThanOrEqual(SEALED);
        expect(previousCore, `khung ${frame}: lõi ở khung trước commit`).toBeGreaterThanOrEqual(SEALED);
      }
      previousScene = drawn.scene;
      previousCore = core;
    }
    expect(commits).toBe(1);
  });
});
