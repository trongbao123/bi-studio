import { ACESFilmicToneMapping, PerspectiveCamera, Scene, type Object3D, type WebGLRenderer } from "three";
import { cameraDrift, cameraFlight, COMMIT_PROGRESS, crossRealmFlight, lookBlend, TRANSITION_SEC } from "@/lib/scene3d/xianxia/camera-flight";
import { createPostChain, type PostChainFactory } from "@/lib/scene3d/xianxia/post-fx";
import { stillQuality, type RenderQuality } from "@/lib/scene3d/xianxia/quality";
import { resolveImplementedRealm, type RealmChoice, type RealmId } from "@/lib/scene3d/xianxia/realm";
import type { ActorLayout, CameraStation, Realm, RealmFactory } from "@/lib/scene3d/xianxia/realms/realm-contract";
import { releaseSharedAssets, retainSharedAssets } from "@/lib/scene3d/xianxia/realms/shared-assets";
import { createRealm } from "@/lib/scene3d/xianxia/realms/registry";
import { createWorldActors, type WorldActors } from "@/lib/scene3d/xianxia/world-actors";
import { apexCloudSpot, createTransitionClouds, entryCloudSpot, exitCloudSpot, type CloudSlot, type CloudSpot, type TransitionClouds } from "@/lib/scene3d/xianxia/world-clouds";
import { cloneLook, mixLook, type RealmLook } from "@/lib/scene3d/xianxia/realms/realm-look";
import { createScreenOverlay, type ScreenOverlay } from "@/lib/scene3d/xianxia/world-overlay";
import { createPostController, type PostController } from "@/lib/scene3d/xianxia/world-post";

export type WorldSize = { width: number; height: number };

/** Độ đục lớp phủ tối của ảnh tĩnh (trang chi tiết video). */
export const STILL_DIM = 0.35;

/** `applied`: cõi/trạm sẵn sàng bay (hoặc trùng choice); `superseded`: bị lời gọi sau đè; `failed`: dựng hoặc biên dịch lỗi. */
export type RealmSwitch = "applied" | "superseded" | "failed";

export type XianxiaWorld = {
  /** Không bao giờ reject; gọi dồn thì lần cuối thắng. */
  setRealm(choice: RealmChoice): Promise<RealmSwitch>;
  /** Vẽ khung ở t tuyệt đối: cùng t cho cùng khung, không phụ thuộc các lần vẽ trước (trừ lúc đang bay giữa trạm). */
  renderAt(tSec: number): void;
  /** Hoãn tới hết bận nếu đang biên dịch hoặc bay. */
  setQuality(quality: RenderQuality): void;
  /** Áp ngay cả khi đang bận. */
  resize(size: WorldSize): void;
  isBusy(): boolean;
  dispose(): void;
};

export type XianxiaWorldOptions = {
  renderer: WebGLRenderer;
  size: WorldSize;
  quality: RenderQuality;
  seed?: number;
  /** GLB rồng đã nạp; bỏ trống thì dùng rồng thủ tục. */
  dragonModel?: Object3D;
  /** Bố cục đường bay nhân vật; bỏ trống = phim (điện ảnh). Nền trang truyền `web`. */
  actorLayout?: ActorLayout;
  realmFactory?: RealmFactory;
  resolveRealm?: (id: RealmId) => RealmId;
  postChainFactory?: PostChainFactory;
  onError?: (error: unknown) => void;
};

const CLEAR_COLOR = 0x05060a;
const CAMERA_NEAR = 0.5;
const CAMERA_FAR = 2500;
const CAMERA_FOV_DEFAULT = 40;
const DIM_COLOR = [0, 0, 0] as const;
const BANK_SEED_OFFSET = 1;

/** Một lời gọi `setRealm` đã dựng xong cõi hoặc dùng lại cõi đang hiện. */
type Request = {
  choice: RealmChoice;
  realmId: RealmId;
  realm: Realm;
  /** Cõi do request dựng thì request huỷ phải dispose; cõi đang hiện của world thì không. Request đổi trạm của cõi đang bay tới thừa hưởng quyền sở hữu của chuyến trước. */
  owned: boolean;
  station: CameraStation;
  settle(result: RealmSwitch): void;
};

type Displayed = { realm: Realm; realmId: RealmId; stationKey: RealmId; still: boolean; station: CameraStation };

/** `cross`: đổi sang cõi khác (hai chặng, đổi cảnh ở lõi mây); `local`: cùng cõi, khác trạm (một khối mây ở đỉnh đường bay). */
type FlightKind = "cross" | "local";

type Flight = {
  request: Request;
  kind: FlightKind;
  startSec: number;
  from: CameraStation;
  to: CameraStation;
  committed: boolean;
  /** `lookBlend` tại lúc chốt look nền (0 với chuyến mới); trọng số look = phần còn lại của `lookBlend` sau mốc này, để đổi đích giữa cửa sổ không làm look nhảy. */
  blendFloor: number;
  /** `lookBlend` của khung vừa vẽ gần nhất. */
  shownBlend: number;
};

const blankStation = (): CameraStation => ({ position: [0, 0, 0], target: [0, 0, 0], fov: 0 });

function copyStation(source: CameraStation, out: CameraStation): CameraStation {
  for (let axis = 0; axis < 3; axis += 1) {
    out.position[axis] = source.position[axis];
    out.target[axis] = source.target[axis];
  }
  out.fov = source.fov;
  return out;
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value || 0));

function toDisplayed(request: Request): Displayed {
  return { realm: request.realm, realmId: request.realmId, stationKey: request.choice.realm, still: request.choice.still, station: request.station };
}

function makeRequest(choice: RealmChoice, realmId: RealmId, realm: Realm, owned: boolean): { request: Request; done: Promise<RealmSwitch> } {
  let settle: (result: RealmSwitch) => void = () => {};
  const done = new Promise<RealmSwitch>((resolve) => {
    settle = resolve;
  });
  return { request: { choice, realmId, realm, owned, station: realm.stationFor(choice.realm), settle }, done };
}

class XianxiaWorldImpl implements XianxiaWorld {
  private readonly renderer: WebGLRenderer;
  private readonly realmFactory: RealmFactory;
  private readonly resolveRealm: (id: RealmId) => RealmId;
  private readonly camera: PerspectiveCamera;
  private readonly post: PostController;
  private readonly dim: ScreenOverlay = createScreenOverlay({ name: "screen-dim", color: DIM_COLOR });
  private readonly clouds: TransitionClouds;
  private readonly idleScene = new Scene();
  private readonly pose = blankStation();
  private readonly driftScratch = blankStation();
  private appliedQuality: RenderQuality;
  private pendingQuality: RenderQuality | null = null;
  private displayed: Displayed | null = null;
  private actors: WorldActors | null = null;
  private compiling: Request | null = null;
  private queued: Request | null = null;
  private flight: Flight | null = null;
  private looks: { base: RealmLook; mix: RealmLook } | null = null;
  private appliedLook: RealmLook | null = null;
  private disposed = false;

  constructor(private readonly opts: XianxiaWorldOptions) {
    this.renderer = opts.renderer;
    this.realmFactory = opts.realmFactory ?? createRealm;
    this.resolveRealm = opts.resolveRealm ?? resolveImplementedRealm;
    this.appliedQuality = opts.quality;
    this.renderer.setClearColor(CLEAR_COLOR, 1);
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.camera = new PerspectiveCamera(CAMERA_FOV_DEFAULT, opts.size.width / opts.size.height, CAMERA_NEAR, CAMERA_FAR);
    this.post = createPostController({ renderer: opts.renderer, factory: opts.postChainFactory ?? createPostChain, size: opts.size, quality: opts.quality });
    retainSharedAssets();
    this.clouds = createTransitionClouds({ seed: (opts.seed ?? 0) + BANK_SEED_OFFSET, particleDensity: opts.quality.particleDensity });
  }

  isBusy(): boolean {
    return this.compiling !== null || this.queued !== null || this.flight !== null;
  }

  setRealm(choice: RealmChoice): Promise<RealmSwitch> {
    if (this.disposed) return Promise.resolve("superseded");
    this.supersedePending();
    const realmId = this.resolveRealm(choice.realm);
    const live = this.flight ? toDisplayed(this.flight.request) : this.displayed;
    if (!live || live.realmId !== realmId) return this.buildRealm(choice, realmId);
    if (live.stationKey === choice.realm && live.still === choice.still) {
      this.flushQuality();
      return Promise.resolve("applied");
    }
    try {
      const { request, done } = makeRequest(choice, realmId, live.realm, false);
      this.queued = request;
      request.settle("applied");
      return done;
    } catch (error) {
      this.opts.onError?.(error);
      return Promise.resolve("failed");
    }
  }

  renderAt(tSec: number): void {
    if (this.disposed) return;
    this.advance(tSec);
    this.flushQuality();
    this.post.setTime(tSec);
    this.poseCamera(tSec);
    if (!this.displayed) {
      this.post.render(this.idleScene, this.camera);
      return;
    }
    this.displayed.realm.update(tSec);
    this.actors?.update(tSec);
    this.post.render(this.displayed.realm.scene, this.camera);
  }

  setQuality(quality: RenderQuality): void {
    if (this.disposed) return;
    this.pendingQuality = quality;
    this.flushQuality();
  }

  resize(size: WorldSize): void {
    if (this.disposed) return;
    this.camera.aspect = size.width / size.height;
    this.camera.updateProjectionMatrix();
    this.post.resize(size);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    try {
      this.clouds.hideAll();
      this.supersedePending();
      if (this.flight && !this.flight.committed && this.flight.request.owned) this.flight.request.realm.dispose();
      this.flight = null;
      this.actors?.dispose();
      this.displayed?.realm.dispose();
      this.post.dispose();
      this.dim.dispose();
      this.clouds.dispose();
    } finally {
      releaseSharedAssets();
    }
  }

  private effectiveQuality(still: boolean): RenderQuality {
    return still ? stillQuality(this.appliedQuality) : this.appliedQuality;
  }

  private applyQuality(quality: RenderQuality): void {
    this.appliedQuality = quality;
    this.pendingQuality = null;
    if (this.displayed) this.displayed.realm.setQuality(this.effectiveQuality(this.displayed.still));
    this.actors?.setQuality(quality);
    this.clouds.setDensity(quality.particleDensity);
    this.post.setQuality(quality);
  }

  private flushQuality(): void {
    if (this.pendingQuality && !this.isBusy()) this.applyQuality(this.pendingQuality);
  }

  private mountOverlays(scene: Scene): void {
    scene.add(this.dim.mesh);
  }

  private supersedePending(): void {
    const stale = [this.compiling, this.queued];
    this.compiling = null;
    this.queued = null;
    for (const request of stale) {
      if (!request) continue;
      if (request.owned) request.realm.dispose();
      request.settle("superseded");
    }
  }

  private buildRealm(choice: RealmChoice, realmId: RealmId): Promise<RealmSwitch> {
    let realm: Realm | undefined;
    let made: ReturnType<typeof makeRequest>;
    try {
      realm = this.realmFactory(realmId, this.opts.seed ?? 0);
      realm.setQuality(this.effectiveQuality(choice.still));
      made = makeRequest(choice, realmId, realm, true);
    } catch (error) {
      realm?.dispose();
      this.opts.onError?.(error);
      return Promise.resolve("failed");
    }
    return this.installAfterCompile(made.request, made.done);
  }

  private async installAfterCompile(request: Request, done: Promise<RealmSwitch>): Promise<RealmSwitch> {
    this.compiling = request;
    try {
      await this.compileBeforeFlight(request.realm);
    } catch (error) {
      if (this.compiling !== request) return done;
      this.compiling = null;
      request.realm.dispose();
      this.opts.onError?.(error);
      return "failed";
    }
    if (this.compiling !== request) return done;
    this.compiling = null;
    if (this.displayed) {
      this.queued = request;
    } else {
      try {
        this.installFirst(request);
      } catch (error) {
        this.displayed = null;
        this.actors = null;
        request.realm.dispose();
        this.opts.onError?.(error);
        return "failed";
      }
    }
    request.settle("applied");
    return done;
  }

  /** Biên dịch trước cảnh đích, nhân vật và hai khối mây với render target của hậu kỳ đang bind, nên lần vẽ đầu không khựng vì shader. */
  private compileBeforeFlight(realm: Realm): Promise<unknown> {
    const { camera, post } = this;
    const objects: Object3D[] = [realm.scene, ...(this.actors?.objects() ?? []), ...this.clouds.objects()];
    return Promise.all(objects.map((object) => post.compileAsync(object, camera, realm.scene)));
  }

  private actorPathsOf(request: Request): ReturnType<Realm["actorPathsFor"]> {
    return request.realm.actorPathsFor(request.choice.realm, this.opts.actorLayout ?? "film");
  }

  private installFirst(request: Request): void {
    const actors = createWorldActors({ paths: this.actorPathsOf(request), dragonModel: this.opts.dragonModel, quality: this.appliedQuality });
    try {
      actors.mountOn(request.realm.scene);
      this.mountOverlays(request.realm.scene);
    } catch (error) {
      actors.dispose();
      throw error;
    }
    this.actors = actors;
    this.displayed = toDisplayed(request);
    this.dim.setOpacity(request.choice.still ? STILL_DIM : 0);
    this.looks = { base: cloneLook(request.realm.look), mix: cloneLook(request.realm.look) };
    this.actors.setCast(request.realm.look.cast);
    this.applyLook(request.realm.look);
  }

  private applyLook(look: RealmLook): void {
    this.appliedLook = look;
    this.renderer.toneMappingExposure = look.exposure;
    this.post.setLook(look);
  }

  /** Giữ bản sao look đang áp làm điểm xuất phát của lần nội suy kế tiếp. */
  private snapshotAppliedLook(): void {
    const { base } = this.looks!;
    mixLook(this.appliedLook!, this.appliedLook!, 0, base);
  }

  /** Đặt khối mây vào cảnh với màu của look đang áp. */
  private showCloud(slot: CloudSlot, scene: Scene, spot: CloudSpot): void {
    this.clouds.show(slot, { ...spot, scene, style: this.appliedLook! });
  }

  /** Chuyến cùng cõi: khối mây ở đỉnh đường bay; chuyến khác cõi: khối mây cõi cũ ở `exitStation`. */
  private showExitCloud(flight: Flight): void {
    const spot = flight.kind === "cross" ? exitCloudSpot(flight.from) : apexCloudSpot(flight.from, flight.to);
    this.showCloud("exit", this.displayed!.realm.scene, spot);
  }

  /** Khối mây cõi mới ở `entryStation` của trạm đích, gắn vào cảnh đích. */
  private showEntryCloud(flight: Flight): void {
    this.showCloud("entry", flight.request.realm.scene, entryCloudSpot(flight.to));
  }

  /**
   * Bắt đầu bay từ tư thế camera đang hiện tới trạm của `request`.
   *
   * @remarks Chuyến khác cõi chưa commit mà đích mới cũng khác cõi thì giữ nguyên mốc thời gian, chỉ đổi đích (đích cũ chưa hiện bị dispose);
   * các trường hợp còn lại bay từ tư thế hiện tại với u = 0. Nhân vật chỉ đổi đường ở commit với chuyến khác cõi.
   */
  private startFlight(request: Request, tSec: number): void {
    const displayed = this.displayed!;
    const previous = this.flight;
    const kind: FlightKind = request.realm === displayed.realm ? "local" : "cross";
    if (previous && !previous.committed && previous.kind === "cross" && kind === "cross") {
      this.retargetFlight(previous, request);
      return;
    }
    this.releaseAbandonedFlight(previous, request);
    const from = previous ? copyStation(this.pose, blankStation()) : copyStation(cameraDrift(displayed.station, tSec, displayed.still, this.driftScratch), blankStation());
    const to = copyStation(cameraDrift(request.station, tSec + TRANSITION_SEC, request.choice.still, this.driftScratch), blankStation());
    this.snapshotAppliedLook();
    if (kind === "local") this.actors?.flyTo(this.actorPathsOf(request), TRANSITION_SEC);
    const flight: Flight = { request, kind, startSec: tSec, from, to, committed: false, blendFloor: 0, shownBlend: 0 };
    this.flight = flight;
    this.showExitCloud(flight);
    if (kind === "cross") this.showEntryCloud(flight);
  }

  /** Đổi đích của chuyến khác cõi chưa commit: mốc `startSec` giữ nguyên, look nền là look đang áp. */
  private retargetFlight(flight: Flight, request: Request): void {
    const abandoned = flight.request;
    this.snapshotAppliedLook();
    flight.blendFloor = flight.shownBlend;
    flight.request = request;
    flight.to = copyStation(cameraDrift(request.station, flight.startSec + TRANSITION_SEC, request.choice.still, this.driftScratch), blankStation());
    this.showEntryCloud(flight);
    if (request.realm === abandoned.realm) request.owned = abandoned.owned;
    else if (abandoned.owned) abandoned.realm.dispose();
  }

  /** Chuyến trước bị thay: bỏ đích chưa hiện (nếu do chuyến đó dựng) và gỡ khối mây cõi mới đang còn trong cảnh. */
  private releaseAbandonedFlight(previous: Flight | null, next: Request): void {
    if (!previous) return;
    const isUnshownTarget = !previous.committed && previous.request.owned && previous.request.realm !== next.realm;
    if (isUnshownTarget) previous.request.realm.dispose();
    if (previous.committed && previous.kind === "cross") this.clouds.hide("entry");
  }

  /**
   * Đổi cảnh hiện sang cõi đích. Chuyến khác cõi: gỡ khối mây cõi cũ khỏi cảnh, chuyển nhân vật + lớp tối sang cảnh mới, nhân vật đi theo đường cõi mới
   * (`flyTo(…, 0)`) và theo `cast` của cõi mới, dispose cõi cũ, đặt khối mây cõi mới quanh camera. Mọi chuyến áp chất lượng theo `still` của đích.
   */
  private commit(flight: Flight): void {
    const previous = this.displayed!;
    const { request } = flight;
    if (flight.kind === "cross") {
      this.clouds.hide("exit");
      this.actors?.mountOn(request.realm.scene);
      this.mountOverlays(request.realm.scene);
      this.actors?.flyTo(this.actorPathsOf(request), 0);
      this.actors?.setCast(request.realm.look.cast);
      previous.realm.dispose();
    }
    this.displayed = toDisplayed(request);
    this.dim.setOpacity(request.choice.still ? STILL_DIM : 0);
    request.realm.setQuality(this.effectiveQuality(request.choice.still));
    flight.committed = true;
  }

  /** Tiến độ tuyệt đối u của chuyến tại `tSec`, kẹp vào [0, 1]; mọi quyết định theo u (chặng camera, commit, look) dùng đúng giá trị này. */
  private progressOf(flight: Flight, tSec: number): number {
    return clamp01((tSec - flight.startSec) / TRANSITION_SEC);
  }

  private finishFlight(): void {
    this.flight = null;
    this.clouds.hideAll();
  }

  private advance(tSec: number): void {
    if (this.queued) {
      const request = this.queued;
      this.queued = null;
      this.startFlight(request, tSec);
    }
    const flight = this.flight;
    if (!flight) return;
    if (!flight.committed && this.progressOf(flight, tSec) >= COMMIT_PROGRESS) this.commit(flight);
    if (tSec >= flight.startSec + TRANSITION_SEC) this.finishFlight();
  }

  private poseCamera(tSec: number): void {
    if (!this.displayed) return;
    const { flight, pose, camera } = this;
    if (flight) this.poseFlight(flight, tSec);
    else cameraDrift(this.displayed.station, tSec, this.displayed.still, pose);
    camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
    camera.lookAt(pose.target[0], pose.target[1], pose.target[2]);
    if (camera.fov !== pose.fov) {
      camera.fov = pose.fov;
      camera.updateProjectionMatrix();
    }
  }

  /** Camera của chuyến, look nội suy (chuyến khác cõi) và khối mây đang hiện quanh camera. */
  private poseFlight(flight: Flight, tSec: number): void {
    const progress = this.progressOf(flight, tSec);
    if (flight.kind === "cross") crossRealmFlight(flight.from, flight.to, progress, this.pose);
    else cameraFlight(flight.from, flight.to, progress, this.pose);
    this.applyFlightLook(flight, progress);
    const slot: CloudSlot = flight.kind === "cross" && flight.committed ? "entry" : "exit";
    this.clouds.follow(slot, { cameraPosition: this.pose.position, tSec, style: flight.kind === "cross" ? this.appliedLook! : undefined });
  }

  /** Nội suy look nền → look đích theo `lookBlend`; sau cửa sổ thì áp đúng look hằng của đích. */
  private applyFlightLook(flight: Flight, progress: number): void {
    const target = flight.request.realm.look;
    flight.shownBlend = lookBlend(progress);
    const weight = (flight.shownBlend - flight.blendFloor) / (1 - flight.blendFloor);
    if (weight >= 1) {
      this.applyLook(target);
      return;
    }
    const { base, mix } = this.looks!;
    this.applyLook(mixLook(base, target, weight, mix));
  }
}

/**
 * Thế giới tu tiên: một cõi đang hiện, camera theo trạm (trôi nhẹ hoặc đứng yên khi `still`), rồng + phượng dùng chung qua các cõi,
 * hậu kỳ và chuyển cõi/trạm bằng chuyến bay xuyên khối mây 3D `TRANSITION_SEC`.
 *
 * @remarks Lần dựng cõi đầu tiên không có cõi cũ nên không bay. Đổi cõi: dựng cõi mới, biên dịch trước (cảnh, nhân vật, hai khối mây) xong mới bay;
 * camera bay vào khối mây ở cõi cũ, đến u = `COMMIT_PROGRESS` cảnh, đường bay nhân vật và chặng camera cùng đổi sang cõi mới khi camera nằm trong lõi mây (che kín),
 * look nội suy trong lõi mây rồi camera bay ra ở trạm đích. Cùng cõi khác trạm: camera bay xuyên một khối mây ở đỉnh đường bay, nhân vật trộn sang đường mới.
 * Mốc bắt đầu bay là `tSec` của `renderAt` đầu tiên sau khi sẵn sàng.
 */
export function createXianxiaWorld(opts: XianxiaWorldOptions): XianxiaWorld {
  return new XianxiaWorldImpl(opts);
}
