import { Group, PerspectiveCamera, Scene, type Camera, type ShaderMaterial, type WebGLRenderer } from "three";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { XianxiaActor } from "@/lib/scene3d/xianxia/actor";
import { TRANSITION_SEC } from "@/lib/scene3d/xianxia/camera-flight";
import type { FlightPath } from "@/lib/scene3d/xianxia/flight-path";
import type { PostChain, PostChainFactory, PostChainPlan } from "@/lib/scene3d/xianxia/post-fx";
import { FILM_QUALITY, STILL_PARTICLE_FACTOR, type RenderQuality } from "@/lib/scene3d/xianxia/quality";
import { resolveFilmWorldRequest, type RealmId } from "@/lib/scene3d/xianxia/realm";
import type { ActorLayout, Realm, RealmFactory } from "@/lib/scene3d/xianxia/realms/realm-contract";
import type { RealmLook } from "@/lib/scene3d/xianxia/realms/realm-look";
import { TIEN_CANH_LOOK } from "@/lib/scene3d/xianxia/realms/tien-canh-look";
import { TIEN_CANH_STATIONS } from "@/lib/scene3d/xianxia/realms/tien-canh-layout";
import { createXianxiaWorld, STILL_DIM, type RealmSwitch } from "@/lib/scene3d/xianxia/world";

const made = vi.hoisted(() => ({ dragons: [] as XianxiaActor[], disposedDragons: 0 }));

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

function makeRealmFactory() {
  const realms: FakeRealm[] = [];
  const factory: RealmFactory = (id) => {
    const index = realms.length;
    const setQualityCalls: RenderQuality[] = [];
    let disposed = 0;
    const realm: FakeRealm = {
      id,
      scene: new Scene(),
      look: FAKE_LOOK,
      stationFor: (requested) => structuredClone(TIEN_CANH_STATIONS[requested]),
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

function makeRenderer() {
  const drawn: Array<{ scene: Scene; camera: PerspectiveCamera }> = [];
  const gates: Array<() => void> = [];
  let pixelRatio = 2;
  const state = { mode: "auto" as CompileMode, compileError: new Error("compile hỏng") };
  const renderer = {
    render: vi.fn((scene: Scene, camera: PerspectiveCamera) => drawn.push({ scene, camera })),
    getPixelRatio: () => pixelRatio,
    compileAsync: vi.fn(() => {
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
    state,
    setPixelRatio: (value: number) => {
      pixelRatio = value;
    },
    openGates: () => gates.splice(0).forEach((open) => open()),
  };
}

function makeChainFactory() {
  const chains: Array<{ plan: PostChainPlan; chain: PostChain & { render: ReturnType<typeof vi.fn>; setSize: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn>; setLook: ReturnType<typeof vi.fn>; setTime: ReturnType<typeof vi.fn> } }> = [];
  const factory = vi.fn<PostChainFactory>((_renderer, plan) => {
    const chain = { render: vi.fn(), setSize: vi.fn(), dispose: vi.fn(), setLook: vi.fn(), setTime: vi.fn(), sceneTarget: vi.fn(() => null) };
    chains.push({ plan, chain });
    return chain as unknown as PostChain;
  });
  return { factory, chains };
}

type Rig = ReturnType<typeof buildRig>;

function buildRig(over: { quality?: RenderQuality; resolveRealm?: (id: RealmId) => RealmId; dragonModel?: Group; actorLayout?: ActorLayout } = {}) {
  const realmSet = makeRealmFactory();
  const rendererSet = makeRenderer();
  const chainSet = makeChainFactory();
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
  return { world, onError, ...realmSet, ...rendererSet, ...chainSet };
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
  made.disposedDragons = 0;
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
    rig.openGates();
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

describe("gọi dồn và lỗi", () => {
  it("(c) A→B→C: chỉ C sống, A và B dispose đúng 1 lần, kết quả superseded/superseded/applied", async () => {
    const rig = await readyRig();
    rig.state.mode = "manual";
    const first = rig.world.setRealm(choice("thu-cac"));
    const second = rig.world.setRealm(choice("bien-may"));
    const third = rig.world.setRealm(choice("tran-phap"));
    rig.openGates();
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

describe("nhân vật liên tục", () => {
  it("(e) đổi cõi: đầu rồng giữa hai khung liên tiếp lệch dưới 2·speed/60 và actor sang cảnh mới", async () => {
    const rig = await readyRig();
    rig.world.renderAt(9);
    await rig.world.setRealm(choice("thu-cac"));
    const start = 10;
    const maxSpeed = Math.max(pathFor(0).speed, pathFor(1).speed);
    rig.world.renderAt(start - FRAME_STEP);
    let previous = dragonHead(0);
    for (let t = start; t <= start + TRANSITION_SEC + 0.2; t += FRAME_STEP) {
      rig.world.renderAt(t);
      const head = dragonHead(0);
      expect(Math.hypot(head[0] - previous[0], head[1] - previous[1], head[2] - previous[2])).toBeLessThan((2 * maxSpeed) / 60);
      previous = head;
    }
    expect(rig.realms[1].scene.children.some((child) => child.name === "dragon")).toBe(true);
    expect(rig.realms[0].scene.children.some((child) => child.name === "dragon")).toBe(false);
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
    rig.world.dispose();
    expect(rig.realms[0].disposeCount()).toBe(1);
    expect(actorDispose).toHaveBeenCalledTimes(1);
    expect(rig.chains[0].chain.dispose).toHaveBeenCalledTimes(1);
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

describe("mây chuyển cảnh", () => {
  it("lớp mây phủ kín giữa chuyến bay và tắt ở hai đầu", async () => {
    const rig = await readyRig();
    await rig.world.setRealm(choice("thu-cac"));
    const cloudOf = (scene: Scene) => (scene.getObjectByName("screen-cloud") as unknown as { material: ShaderMaterial }).material.uniforms.uOpacity.value as number;
    rig.world.renderAt(10);
    expect(cloudOf(rig.realms[0].scene)).toBe(0);
    rig.world.renderAt(10 + TRANSITION_SEC / 2);
    expect(cloudOf(rig.realms[1].scene)).toBeCloseTo(1, 6);
    rig.world.renderAt(10 + TRANSITION_SEC);
    expect(cloudOf(rig.realms[1].scene)).toBeCloseTo(0, 6);
  });
});

afterEach(() => {
  made.dragons.length = 0;
});

describe("đổi đích giữa chuyến bay", () => {
  it("I-1: đổi đích ở u=0,3 giữ mây liên tục, không cắt cứng sang cõi trung gian", async () => {
    const rig = await readyRig();
    await rig.world.setRealm(choice("thu-cac"));
    const cloudOf = () => (rig.drawn.at(-1)!.scene.getObjectByName("screen-cloud") as unknown as { material: ShaderMaterial }).material.uniforms.uOpacity.value as number;
    const start = 10;
    rig.world.renderAt(start);
    rig.world.renderAt(start + 0.3 * TRANSITION_SEC);
    const samples: Array<{ opacity: number; scene: Scene }> = [{ opacity: cloudOf(), scene: rig.drawn.at(-1)!.scene }];
    await rig.world.setRealm(choice("bien-may"));
    for (let t = start + 0.3 * TRANSITION_SEC + FRAME_STEP; t <= start + 0.3 * TRANSITION_SEC + TRANSITION_SEC + 0.1; t += FRAME_STEP) {
      rig.world.renderAt(t);
      samples.push({ opacity: cloudOf(), scene: rig.drawn.at(-1)!.scene });
    }
    samples.forEach((sample, index) => {
      if (index === 0) return;
      expect(Math.abs(sample.opacity - samples[index - 1].opacity)).toBeLessThanOrEqual(0.1);
      if (sample.scene !== samples[index - 1].scene) expect(Math.min(sample.opacity, samples[index - 1].opacity)).toBeGreaterThanOrEqual(0.3);
    });
    expect(samples.some((sample) => sample.scene === rig.realms[1].scene)).toBe(false);
    expect(samples.at(-1)!.scene).toBe(rig.realms[2].scene);
    expect(rig.realms.map((realm) => realm.disposeCount())).toEqual([1, 1, 0]);
    expect(rig.world.isBusy()).toBe(false);
  });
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
    const chainSet = makeChainFactory();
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
    await expect(rig.world.setRealm(choice("day-bien"))).resolves.toBe("failed");
    expect(rig.onError).toHaveBeenCalledWith(expect.objectContaining({ message: "Cõi chưa dựng: day-bien" }));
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
    const chainSet = makeChainFactory();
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
