import type { Object3D, Scene } from "three";
import { cameraFlight, entryStation, exitStation } from "@/lib/scene3d/xianxia/camera-flight";
import { createCloudBank, type CloudBank, type CloudBankStyle } from "@/lib/scene3d/xianxia/cloud-bank";
import type { Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import type { CameraStation } from "@/lib/scene3d/xianxia/realms/realm-contract";

/** Vai của hai khối mây: `exit` ở cõi đang rời (hoặc ở đỉnh đường bay cùng cõi), `entry` ở cõi đang tới. */
export type CloudSlot = "exit" | "entry";

/** Tâm và trục bay của một khối mây trong toạ độ thế giới. */
export type CloudSpot = { center: Vec3; axis: Vec3 };

/** Nơi đặt khối mây: cảnh chứa nó, vị trí và màu theo look đang áp. */
export type CloudPlacement = CloudSpot & { scene: Scene; style: CloudBankStyle };

const APEX_PROGRESS = 0.5;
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
 * @remarks Khối mây luôn được gỡ khỏi cảnh (`hide`) trước khi cõi chứa nó dispose để realm không dispose nhầm geometry/material của khối.
 */
export type TransitionClouds = {
  /** Đối tượng 3D của cả hai khối, để biên dịch trước shader. */
  objects(): readonly Object3D[];
  /** Đặt khối mây vào `placement.scene` (rời cảnh cũ), tô màu và hiện. */
  show(slot: CloudSlot, placement: CloudPlacement): void;
  hide(slot: CloudSlot): void;
  hideAll(): void;
  /** Đặt độ đục lõi theo vị trí camera và nhịp trôi theo `tSec` cho khối đang hiện, tô lại màu theo `style` nếu có. */
  follow(slot: CloudSlot, frame: { cameraPosition: Vec3; tSec: number; style?: CloudBankStyle }): void;
  setDensity(particleDensity: number): void;
  dispose(): void;
};

export type TransitionCloudsOptions = { seed: number; particleDensity: number };

/** Dựng hai khối mây (seed khác nhau); mật độ puff theo `particleDensity` ban đầu. */
export function createTransitionClouds(opts: TransitionCloudsOptions): TransitionClouds {
  const banks: Record<CloudSlot, CloudBank> = { exit: createCloudBank({ seed: opts.seed }), entry: createCloudBank({ seed: opts.seed + 1 }) };
  const all = [banks.exit, banks.entry];
  all.forEach((bank) => bank.setDensity(opts.particleDensity));
  const hide = (slot: CloudSlot): void => {
    banks[slot].setVisible(false);
    banks[slot].object.removeFromParent();
  };
  return {
    objects: () => all.map((bank) => bank.object),
    show(slot, placement) {
      const bank = banks[slot];
      bank.object.removeFromParent();
      placement.scene.add(bank.object);
      bank.place(placement.center, placement.axis);
      bank.setStyle(placement.style);
      bank.setVisible(true);
    },
    hide,
    hideAll() {
      hide("exit");
      hide("entry");
    },
    follow(slot, frame) {
      const bank = banks[slot];
      if (frame.style) bank.setStyle(frame.style);
      bank.setCamera(frame.cameraPosition);
      bank.setTime(frame.tSec);
    },
    setDensity: (particleDensity) => all.forEach((bank) => bank.setDensity(particleDensity)),
    dispose: () => all.forEach((bank) => bank.dispose()),
  };
}
