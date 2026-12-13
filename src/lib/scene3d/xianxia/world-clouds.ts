import type { Object3D, Scene } from "three";
import { cameraFlight, entryStation, exitStation } from "@/lib/scene3d/xianxia/camera-flight";
import { bankRetireOpacity, createCloudBank, type CloudBank, type CloudBankStyle } from "@/lib/scene3d/xianxia/cloud-bank";
import type { Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import type { CameraStation } from "@/lib/scene3d/xianxia/realms/realm-contract";

/** Vai của một khối trong pool: `exit` ở cõi đang rời (hoặc ở đỉnh đường bay cùng cõi), `entry` ở cõi đang tới, `retired` đang mờ dần tại chỗ trước khi trả về pool, `free` rảnh. */
type CloudRole = "free" | "exit" | "entry" | "retired";

/** Tâm và trục bay của một khối mây trong toạ độ thế giới. */
export type CloudSpot = { center: Vec3; axis: Vec3 };

/** Nơi đặt khối mây: cảnh chứa nó, vị trí và màu theo look đang áp. */
type CloudPlacement = CloudSpot & { scene: Scene; style: CloudBankStyle };

/** Chuyến bay mà khối mây `exit` phục vụ: `cross` đặt ở `exitStation(from)`, `local` ở đỉnh đường bay `from` → `to`. */
export type ExitCloudRequest = { kind: "cross" | "local"; from: CameraStation; to: CameraStation; scene: Scene; style: CloudBankStyle };

const APEX_PROGRESS = 0.5;
/** Số khối cấp sẵn: exit + entry + hai khối đang nghỉ hưu. */
export const CLOUD_POOL_SIZE = 4;
/** Khối nghỉ hưu có độ hiện dưới mức này coi như vô hình, được phép dùng lại ngay mà không lộ. */
export const RETIRE_REUSE_EPSILON = 0.02;
const MIN_AXIS_LENGTH = 1e-9;
const FALLBACK_AXIS: Vec3 = [0, 0, -1];

function unitBetween(from: Vec3, to: Vec3): Vec3 {
  const x = to[0] - from[0];
  const y = to[1] - from[1];
  const z = to[2] - from[2];
  const length = Math.hypot(x, y, z);
  return length < MIN_AXIS_LENGTH ? FALLBACK_AXIS : [x / length, y / length, z / length];
}

/** Khối mây cõi cũ: ở `exitStation(from)`, trục theo hướng camera lao vào. */
export function exitCloudSpot(from: CameraStation): CloudSpot {
  const { position } = exitStation(from);
  return { center: position, axis: unitBetween(from.position, position) };
}

/** Khối mây cõi mới: ở `entryStation(to)`, trục theo hướng camera bay ra tới trạm đích. */
export function entryCloudSpot(to: CameraStation): CloudSpot {
  const { position } = entryStation(to);
  return { center: position, axis: unitBetween(position, to.position) };
}

/** Khối mây của chuyến cùng cõi: ở đỉnh đường bay `from` → `to`, trục theo hướng bay. */
export function apexCloudSpot(from: CameraStation, to: CameraStation): CloudSpot {
  return { center: cameraFlight(from, to, APEX_PROGRESS).position, axis: unitBetween(from.position, to.position) };
}

/** Một khối trong pool; `retireStart` là `tSec` của khung đầu tiên sau khi nghỉ hưu (null: chưa tới khung đó). */
type PoolEntry = { bank: CloudBank; role: CloudRole; retireStart: number | null; retireLevel: number; introStart: number | null | undefined };

/**
 * Pool khối mây chuyển cảnh của một world.
 *
 * @remarks Không khối nào bị gỡ, dời hay đặt lại khi còn nhìn thấy: khối cũ (chuyến bị thay hoặc hết chuyến) nghỉ hưu tại chỗ,
 * mờ về 0 trong `RETIRE_FADE_SEC` theo `tSec` rồi mới về pool. Chuyến khác cõi: khối trong cảnh cũ được gỡ ở commit lúc lõi che kín
 * và cảnh đổi (`showEntry`), trước khi cõi cũ dispose. Hết khối rảnh thì dùng lại khối nghỉ hưu có độ mờ thấp nhất nếu nó ≤ `RETIRE_REUSE_EPSILON`,
 * nếu không thì mây của chuyến cùng cõi ẩn tới khi có khối (thử lại mỗi khung ở `follow`, khối đặt muộn hiện dần). Chuyến khác cõi không bao giờ hoãn:
 * khối nghỉ hưu mờ nhất bị lấy dù còn thấy, vì commit cần lõi che kín.
 */
export type TransitionClouds = {
  /** Đối tượng 3D của mọi khối trong pool, để biên dịch trước shader. */
  objects(): readonly Object3D[];
  /** Đặt khối `exit` cho chuyến mới vào cảnh đang hiện, tô màu theo look đang áp; chưa có khối rảnh thì hoãn tới khung có khối. */
  showExit(request: ExitCloudRequest): void;
  /** Chuyến khác cõi đã commit: gỡ mọi khối khỏi cảnh cũ rồi đặt khối `entry` quanh `entryStation(to)` trong `scene` của cõi đích. */
  showEntry(to: CameraStation, scene: Scene, style: CloudBankStyle): void;
  /** Chuyến mới bắt đầu: khối đang bao camera (lõi > 0) nằm yên tại chỗ làm khối `entry` cho tới khi camera ra khỏi lõi, mọi khối `exit`/`entry` khác nghỉ hưu mờ dần tại chỗ. */
  adoptCovering(): void;
  /** Hết chuyến: mọi khối `exit`/`entry` nghỉ hưu (mờ dần, tự trả về pool). */
  retireAll(): void;
  /** Gỡ hẳn mọi khối ngay (dispose world). */
  hideAll(): void;
  /** Đặt độ hiện theo camera, tiến độ chuyến `progress` và `tSec` cho mọi khối đang hiện (kể cả khối nghỉ hưu); tô lại màu khối `exit`/`entry` theo `style` nếu có. */
  follow(cameraPosition: Vec3, tSec: number, progress: number, style?: CloudBankStyle): void;
  setDensity(particleDensity: number): void;
  dispose(): void;
};

export type TransitionCloudsOptions = { seed: number; particleDensity: number };

class CloudPool implements TransitionClouds {
  private readonly pool: PoolEntry[];
  private pendingExit: ExitCloudRequest | null = null;

  constructor(opts: TransitionCloudsOptions) {
    this.pool = Array.from({ length: CLOUD_POOL_SIZE }, (_, index): PoolEntry => ({ bank: createCloudBank({ seed: opts.seed + index }), role: "free", retireStart: null, retireLevel: 1, introStart: undefined }));
    this.setDensity(opts.particleDensity);
  }

  objects(): readonly Object3D[] {
    return this.pool.map((entry) => entry.bank.object);
  }

  showExit(request: ExitCloudRequest): void {
    this.retire(this.holder("exit"));
    this.pendingExit = this.placeExit(request, false) ? null : request;
  }

  showEntry(to: CameraStation, scene: Scene, style: CloudBankStyle): void {
    this.hideAll();
    this.show(this.pool[0], "entry", { ...entryCloudSpot(to), scene, style });
  }

  adoptCovering(): void {
    this.pendingExit = null;
    const exit = this.holder("exit");
    const entry = this.holder("entry");
    const exitCovers = exit !== undefined && exit.bank.coreLevel() > 0;
    const entryCovers = entry !== undefined && entry.bank.coreLevel() > 0;
    if (!entryCovers) this.retire(entry);
    if (exitCovers && !entryCovers) exit.role = "entry";
    else this.retire(exit);
  }

  retireAll(): void {
    this.pendingExit = null;
    for (const entry of this.pool) {
      if (entry.role === "exit" || entry.role === "entry") this.retire(entry);
    }
  }

  hideAll(): void {
    this.pendingExit = null;
    this.pool.forEach((entry) => this.release(entry));
  }

  follow(cameraPosition: Vec3, tSec: number, progress: number, style?: CloudBankStyle): void {
    if (this.pendingExit && this.placeExit(this.pendingExit, true)) this.pendingExit = null;
    for (const entry of this.pool) {
      if (entry.role === "free") continue;
      if (entry.role === "retired") {
        this.followRetired(entry, cameraPosition, tSec);
        continue;
      }
      if (style) entry.bank.setStyle(style);
      this.fadeIn(entry, tSec);
      entry.bank.setCamera(cameraPosition, progress);
      entry.bank.setTime(tSec);
    }
  }

  setDensity(particleDensity: number): void {
    this.pool.forEach((entry) => entry.bank.setDensity(particleDensity));
  }

  dispose(): void {
    this.pool.forEach((entry) => entry.bank.dispose());
  }

  private holder(role: CloudRole): PoolEntry | undefined {
    return this.pool.find((entry) => entry.role === role);
  }

  private release(entry: PoolEntry): void {
    entry.role = "free";
    entry.bank.setVisible(false);
    entry.bank.object.removeFromParent();
  }

  /** Khối còn thấy thì nghỉ hưu mờ dần tại chỗ; khối vô hình (≤ `RETIRE_REUSE_EPSILON`) về pool ngay. */
  private retire(entry: PoolEntry | undefined): void {
    if (!entry) return;
    if (entry.bank.visibleLevel() <= RETIRE_REUSE_EPSILON) {
      this.release(entry);
      return;
    }
    entry.role = "retired";
    entry.retireStart = null;
    entry.retireLevel = 1;
  }

  /** Khối rảnh, hoặc khối nghỉ hưu mờ nhất nếu đã vô hình; `force` thì lấy khối nghỉ hưu mờ nhất bất kể mức (nó biến mất); không có thì null. */
  private acquire(force: boolean): PoolEntry | null {
    const free = this.holder("free");
    if (free) return free;
    const dimmest = this.pool.filter((entry) => entry.role === "retired").sort((a, b) => a.bank.visibleLevel() - b.bank.visibleLevel())[0];
    if (!dimmest || (!force && dimmest.bank.visibleLevel() > RETIRE_REUSE_EPSILON)) return null;
    this.release(dimmest);
    return dimmest;
  }

  private show(entry: PoolEntry, role: CloudRole, placement: CloudPlacement): void {
    const { bank } = entry;
    entry.role = role;
    entry.introStart = undefined;
    bank.object.removeFromParent();
    placement.scene.add(bank.object);
    bank.place(placement.center, placement.axis);
    bank.setStyle(placement.style);
    bank.setVisible(true);
  }

  /** Chuyến khác cõi không bao giờ hoãn khối `exit` (commit cần lõi che kín); `isLate` là khối đặt muộn nên hiện dần. */
  private placeExit({ kind, from, to, scene, style }: ExitCloudRequest, isLate: boolean): boolean {
    const entry = this.acquire(kind === "cross");
    if (!entry) return false;
    this.show(entry, "exit", { ...(kind === "cross" ? exitCloudSpot(from) : apexCloudSpot(from, to)), scene, style });
    if (isLate) entry.introStart = null;
    return true;
  }

  /** Khối đặt muộn: độ hiện nhân hệ số tăng êm trong `RETIRE_FADE_SEC` kể từ khung đầu tiên có khối. */
  private fadeIn(entry: PoolEntry, tSec: number): void {
    if (entry.introStart === undefined) return;
    entry.introStart ??= tSec;
    const presence = 1 - bankRetireOpacity(Math.max(0, tSec - entry.introStart));
    entry.bank.setPresence(presence);
    if (presence >= 1) entry.introStart = undefined;
  }

  private followRetired(entry: PoolEntry, cameraPosition: Vec3, tSec: number): void {
    entry.retireStart ??= tSec;
    entry.retireLevel = bankRetireOpacity(Math.max(0, tSec - entry.retireStart));
    if (entry.retireLevel <= 0) {
      this.release(entry);
      return;
    }
    entry.bank.retireFade(entry.retireLevel);
    entry.bank.setCamera(cameraPosition);
    entry.bank.setTime(tSec);
  }
}

/** Dựng pool `CLOUD_POOL_SIZE` khối mây (seed khác nhau); mật độ puff theo `particleDensity` ban đầu. */
export function createTransitionClouds(opts: TransitionCloudsOptions): TransitionClouds {
  return new CloudPool(opts);
}
