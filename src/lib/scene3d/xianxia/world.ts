import { ACESFilmicToneMapping, PerspectiveCamera, Scene, type Object3D, type WebGLRenderer } from "three";
import { cameraDrift, cameraFlight, cloudOpacity, TRANSITION_SEC } from "@/lib/scene3d/xianxia/camera-flight";
import { createPostChain, type PostChainFactory } from "@/lib/scene3d/xianxia/post-fx";
import { stillQuality, type RenderQuality } from "@/lib/scene3d/xianxia/quality";
import { resolveImplementedRealm, type RealmChoice, type RealmId } from "@/lib/scene3d/xianxia/realm";
import type { ActorLayout, CameraStation, Realm, RealmFactory } from "@/lib/scene3d/xianxia/realms/realm-contract";
import { releaseSharedAssets, retainSharedAssets } from "@/lib/scene3d/xianxia/realms/shared-assets";
import { createRealm } from "@/lib/scene3d/xianxia/realms/registry";
import { createWorldActors, type WorldActors } from "@/lib/scene3d/xianxia/world-actors";
import { CLOUD_PALETTE, type RealmLook } from "@/lib/scene3d/xianxia/realms/realm-look";
import { cloudDrift, createScreenOverlay, type ScreenOverlay } from "@/lib/scene3d/xianxia/world-overlay";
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
/** Cảnh đổi sang cõi mới đúng lúc mây phủ kín (giữa chuyến bay). */
const FLIGHT_COMMIT_PROGRESS = 0.5;
const DIM_COLOR = [0, 0, 0] as const;

/** Một lời gọi `setRealm` đã dựng xong cõi hoặc dùng lại cõi đang hiện. */
type Request = {
  choice: RealmChoice;
  realmId: RealmId;
  realm: Realm;
  /** Cõi do request dựng thì request huỷ phải dispose; cõi đang hiện của world thì không. */
  owned: boolean;
  station: CameraStation;
  settle(result: RealmSwitch): void;
};

type Displayed = { realm: Realm; realmId: RealmId; stationKey: RealmId; still: boolean; station: CameraStation };

type Flight = {
  request: Request;
  startSec: number;
  /** Thời lượng thật: chuyến nối tiếp lúc mây đã dày chỉ cần phần còn lại của đường lên. */
  durationSec: number;
  /** Tiến độ mây khi chuyến bắt đầu (0 với chuyến thường), để mây không tụt khi đổi đích giữa chừng. */
  cloudStart: number;
  commitSec: number;
  endSec: number;
  from: CameraStation;
  to: CameraStation;
  committed: boolean;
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
  private readonly cloud: ScreenOverlay = createScreenOverlay({ name: "screen-cloud", color: CLOUD_PALETTE.body, cloud: true });
  private readonly dim: ScreenOverlay = createScreenOverlay({ name: "screen-dim", color: DIM_COLOR, cloud: false });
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
  private cloudLevel = 0;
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
    this.cloud.setTime(tSec);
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
    this.supersedePending();
    if (this.flight && !this.flight.committed && this.flight.request.owned) this.flight.request.realm.dispose();
    this.flight = null;
    this.actors?.dispose();
    this.displayed?.realm.dispose();
    this.post.dispose();
    releaseSharedAssets();
    this.cloud.dispose();
    this.dim.dispose();
  }

  private effectiveQuality(still: boolean): RenderQuality {
    return still ? stillQuality(this.appliedQuality) : this.appliedQuality;
  }

  private applyQuality(quality: RenderQuality): void {
    this.appliedQuality = quality;
    this.pendingQuality = null;
    if (this.displayed) this.displayed.realm.setQuality(this.effectiveQuality(this.displayed.still));
    this.actors?.setQuality(quality);
    this.post.setQuality(quality);
  }

  private flushQuality(): void {
    if (this.pendingQuality && !this.isBusy()) this.applyQuality(this.pendingQuality);
  }

  private mountOverlays(scene: Scene): void {
    scene.add(this.cloud.mesh, this.dim.mesh);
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
      await this.renderer.compileAsync(request.realm.scene, this.camera);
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
    this.applyLook(request.realm.look);
  }

  private applyLook(look: RealmLook): void {
    this.renderer.toneMappingExposure = look.exposure;
    this.post.setLook(look);
  }

  /**
   * Bắt đầu bay từ tư thế camera đang hiện tới trạm của `request`. Đang bay dở thì bay tiếp từ tư thế hiện tại với mây
   * tiếp nối độ đục hiện có; đích cũ chưa kịp hiện thì bị bỏ (dispose), không cắt cảnh.
   */
  private startFlight(request: Request, tSec: number): void {
    const previous = this.flight;
    const from = previous ? copyStation(this.pose, blankStation()) : copyStation(cameraDrift(this.displayed!.station, tSec, this.displayed!.still, this.driftScratch), blankStation());
    if (previous && !previous.committed && previous.request.owned && previous.request.realm !== request.realm) previous.request.realm.dispose();
    const cloudStart = previous ? Math.asin(Math.min(1, this.cloudLevel)) / Math.PI : 0;
    const durationSec = TRANSITION_SEC * (1 - cloudStart);
    const to = copyStation(cameraDrift(request.station, tSec + durationSec, request.choice.still, this.driftScratch), blankStation());
    this.cloud.setDrift(...cloudDrift(from, to));
    this.actors?.flyTo(this.actorPathsOf(request), TRANSITION_SEC);
    const toCommit = Math.max(0, FLIGHT_COMMIT_PROGRESS - cloudStart) / (1 - cloudStart);
    this.flight = { request, startSec: tSec, durationSec, cloudStart, commitSec: tSec + durationSec * toCommit, endSec: tSec + durationSec, from, to, committed: false };
  }

  /** Đổi cảnh hiện sang cõi đích: chuyển nhân vật + lớp phủ, dispose cõi cũ, áp chất lượng theo `still` của đích. */
  private commit(target: Flight): void {
    const previous = this.displayed!;
    const { request } = target;
    if (request.realm !== previous.realm) {
      this.actors?.mountOn(request.realm.scene);
      this.mountOverlays(request.realm.scene);
      previous.realm.dispose();
    }
    this.displayed = toDisplayed(request);
    this.dim.setOpacity(request.choice.still ? STILL_DIM : 0);
    request.realm.setQuality(this.effectiveQuality(request.choice.still));
    this.applyLook(request.realm.look);
    target.committed = true;
  }

  private advance(tSec: number): void {
    if (this.queued) {
      const request = this.queued;
      this.queued = null;
      this.startFlight(request, tSec);
    }
    if (!this.flight) return;
    if (!this.flight.committed && tSec >= this.flight.commitSec) this.commit(this.flight);
    if (tSec >= this.flight.endSec) this.flight = null;
  }

  private poseCamera(tSec: number): void {
    if (!this.displayed) return;
    const { flight, pose, camera } = this;
    const progress = flight ? clamp01((tSec - flight.startSec) / flight.durationSec) : 0;
    if (flight) cameraFlight(flight.from, flight.to, progress, pose);
    else cameraDrift(this.displayed.station, tSec, this.displayed.still, pose);
    this.cloudLevel = flight ? cloudOpacity(flight.cloudStart + progress * (1 - flight.cloudStart)) : 0;
    this.cloud.setOpacity(this.cloudLevel);
    camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
    camera.lookAt(pose.target[0], pose.target[1], pose.target[2]);
    if (camera.fov !== pose.fov) {
      camera.fov = pose.fov;
      camera.updateProjectionMatrix();
    }
  }
}

/**
 * Thế giới tu tiên: một cõi đang hiện, camera theo trạm (trôi nhẹ hoặc đứng yên khi `still`), rồng + phượng dùng chung qua các cõi,
 * hậu kỳ và chuyển cõi/trạm bằng chuyến bay xuyên mây `TRANSITION_SEC`.
 *
 * @remarks Lần dựng cõi đầu tiên không có cõi cũ nên không bay. Đổi cõi: dựng cõi mới, biên dịch xong mới bay; giữa chuyến bay
 * (mây phủ kín) cảnh đổi sang cõi mới và rồng/phượng được chuyển sang cảnh mới. Khi bay, camera đi từ tư thế đang hiện tới
 * trạm đích (tính cả độ trôi lúc tới) nên không giật. Mốc bắt đầu bay là `tSec` của `renderAt` đầu tiên sau khi sẵn sàng.
 */
export function createXianxiaWorld(opts: XianxiaWorldOptions): XianxiaWorld {
  return new XianxiaWorldImpl(opts);
}
