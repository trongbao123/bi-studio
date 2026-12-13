import type { Object3D, Scene } from "three";
import { cameraFlight, entryStation, exitStation } from "@/lib/scene3d/xianxia/camera-flight";
import { createCloudBank, type CloudBank, type CloudBankStyle } from "@/lib/scene3d/xianxia/cloud-bank";
import type { Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import type { CameraStation } from "@/lib/scene3d/xianxia/realms/realm-contract";

/** Vai của hai khối mây: `exit` ở cõi đang rời (hoặc ở đỉnh đường bay cùng cõi), `entry` ở cõi đang tới. */
type CloudSlot = "exit" | "entry";

/** Tâm và trục bay của một khối mây trong toạ độ thế giới. */
export type CloudSpot = { center: Vec3; axis: Vec3 };

/** Nơi đặt khối mây: cảnh chứa nó, vị trí và màu theo look đang áp. */
type CloudPlacement = CloudSpot & { scene: Scene; style: CloudBankStyle };

/** Chuyến bay mà khối mây `exit` phục vụ: `cross` đặt ở `exitStation(from)`, `local` ở đỉnh đường bay `from` → `to`. */
export type ExitCloudRequest = { kind: "cross" | "local"; from: CameraStation; to: CameraStation; scene: Scene; style: CloudBankStyle };

const APEX_PROGRESS = 0.5;
const SLOTS: readonly CloudSlot[] = ["exit", "entry"];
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

/**
 * Hai khối mây chuyển cảnh của một world.
 *
 * @remarks Khối mây luôn được gỡ khỏi cảnh trước khi cõi chứa nó dispose để realm không dispose nhầm geometry/material của khối
 * (`showEntry` chuyển khối sang cảnh đích, `hide`/`hideAll` gỡ hẳn).
 */
export type TransitionClouds = {
  /** Đối tượng 3D của cả hai khối, để biên dịch trước shader. */
  objects(): readonly Object3D[];
  /** Đặt khối `exit` cho chuyến mới vào cảnh đang hiện, tô màu theo look đang áp. */
  showExit(request: ExitCloudRequest): void;
  /** Đặt khối `entry` quanh `entryStation(to)` trong `scene` của cõi đích (rời cảnh cũ nếu đang ở đó). */
  showEntry(to: CameraStation, scene: Scene, style: CloudBankStyle): void;
  /** Chuyến mới bắt đầu lúc camera còn trong lõi một khối: khối đó nằm yên tại chỗ làm khối `entry` cho tới khi camera tự ra khỏi lõi (độ phủ giảm dần theo chuyển động camera thay vì đứt); không khối nào bao camera thì gỡ khối `entry` cũ. */
  adoptCovering(): void;
  hideExit(): void;
  hideAll(): void;
  /** Đặt độ đục lõi theo vị trí camera, độ hiện theo tiến độ chuyến `progress` và nhịp trôi theo `tSec` cho mọi khối đang hiện, tô lại màu theo `style` nếu có. */
  follow(cameraPosition: Vec3, tSec: number, progress: number, style?: CloudBankStyle): void;
  setDensity(particleDensity: number): void;
  dispose(): void;
};

export type TransitionCloudsOptions = { seed: number; particleDensity: number };

/** Dựng hai khối mây (seed khác nhau); mật độ puff theo `particleDensity` ban đầu. */
export function createTransitionClouds(opts: TransitionCloudsOptions): TransitionClouds {
  const banks: Record<CloudSlot, CloudBank> = { exit: createCloudBank({ seed: opts.seed }), entry: createCloudBank({ seed: opts.seed + 1 }) };
  const shown: Record<CloudSlot, boolean> = { exit: false, entry: false };
  const allBanks = [banks.exit, banks.entry];
  allBanks.forEach((bank) => bank.setDensity(opts.particleDensity));
  const hide = (slot: CloudSlot): void => {
    shown[slot] = false;
    banks[slot].setVisible(false);
    banks[slot].object.removeFromParent();
  };
  const show = (slot: CloudSlot, placement: CloudPlacement): void => {
    const bank = banks[slot];
    bank.object.removeFromParent();
    placement.scene.add(bank.object);
    bank.place(placement.center, placement.axis);
    bank.setStyle(placement.style);
    bank.setVisible(true);
    shown[slot] = true;
  };
  return {
    objects: () => allBanks.map((bank) => bank.object),
    showExit({ kind, from, to, scene, style }) {
      show("exit", { ...(kind === "cross" ? exitCloudSpot(from) : apexCloudSpot(from, to)), scene, style });
    },
    showEntry: (to, scene, style) => show("entry", { ...entryCloudSpot(to), scene, style }),
    adoptCovering() {
      const exitCovers = shown.exit && banks.exit.coreLevel() > 0;
      const entryCovers = shown.entry && banks.entry.coreLevel() > 0;
      if (exitCovers && !entryCovers) {
        [banks.exit, banks.entry] = [banks.entry, banks.exit];
        [shown.exit, shown.entry] = [shown.entry, shown.exit];
      } else if (!entryCovers) {
        hide("entry");
      }
    },
    hideExit: () => hide("exit"),
    hideAll() {
      hide("exit");
      hide("entry");
    },
    follow(cameraPosition, tSec, progress, style) {
      for (const slot of SLOTS) {
        if (!shown[slot]) continue;
        if (style) banks[slot].setStyle(style);
        banks[slot].setCamera(cameraPosition, progress);
        banks[slot].setTime(tSec);
      }
    },
    setDensity: (particleDensity) => allBanks.forEach((bank) => bank.setDensity(particleDensity)),
    dispose: () => allBanks.forEach((bank) => bank.dispose()),
  };
}
