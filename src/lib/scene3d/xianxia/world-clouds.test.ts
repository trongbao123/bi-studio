import { Scene } from "three";
import { describe, expect, it } from "vitest";
import { RETIRE_FADE_SEC } from "@/lib/scene3d/xianxia/cloud-bank";
import type { Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import type { CameraStation } from "@/lib/scene3d/xianxia/realms/realm-contract";
import { apexCloudSpot, CLOUD_POOL_SIZE, createTransitionClouds, type ExitCloudRequest } from "@/lib/scene3d/xianxia/world-clouds";

const FAR_CAMERA: Vec3 = [0, 0, 500];
const FRAME_SEC = 1 / 60;
const station = (x: number): CameraStation => ({ position: [x, 0, 0], target: [x, 0, -10], fov: 50 });
const APEX: Vec3 = apexCloudSpot(station(0), station(100)).center;
const START_CAMERA: Vec3 = [APEX[0], APEX[1], APEX[2] + 60];
/** Cạnh lõi: ngoài bán kính lõi (không bao camera) nhưng khối đã hiện đủ. */
const BESIDE_CAMERA: Vec3 = [APEX[0], APEX[1], APEX[2] + 6];
const styleOf = { veil: [0.1, 0.1, 0.1], veilRim: [1, 1, 1], keyLight: [0, 1, 0] } as const;

function requestIn(scene: Scene): ExitCloudRequest {
  return { kind: "local", from: station(0), to: station(100), scene, style: { veil: [...styleOf.veil], veilRim: [...styleOf.veilRim], keyLight: [...styleOf.keyLight] } };
}

const shownBanks = (scene: Scene): number => scene.children.filter((child) => child.name === "cloud-bank" && child.visible).length;

describe("pool khối mây: hết khối rảnh", () => {
  it("mọi khối nghỉ hưu còn thấy thì mây chuyến mới ẩn tới khi có khối hết mờ; không khối nào bị gỡ khi còn thấy", () => {
    const scene = new Scene();
    const clouds = createTransitionClouds({ seed: 1, particleDensity: 1 });
    for (let cycle = 0; cycle < CLOUD_POOL_SIZE; cycle += 1) {
      clouds.showExit(requestIn(scene));
      clouds.follow(START_CAMERA, 0, 0);
      clouds.follow(BESIDE_CAMERA, 0, 0);
      clouds.adoptCovering();
    }
    expect(shownBanks(scene)).toBe(CLOUD_POOL_SIZE);
    clouds.showExit(requestIn(scene));
    clouds.follow(FAR_CAMERA, 0, 0);
    expect(shownBanks(scene)).toBe(CLOUD_POOL_SIZE);
    for (let t = FRAME_SEC; t < RETIRE_FADE_SEC * 0.9; t += FRAME_SEC) {
      clouds.follow(FAR_CAMERA, t, 0);
      expect(shownBanks(scene), `t=${t.toFixed(3)}`).toBe(CLOUD_POOL_SIZE);
    }
    clouds.follow(FAR_CAMERA, RETIRE_FADE_SEC + FRAME_SEC, 0);
    expect(shownBanks(scene)).toBe(0);
    clouds.follow(FAR_CAMERA, RETIRE_FADE_SEC + 2 * FRAME_SEC, 0);
    expect(shownBanks(scene)).toBe(1);
    clouds.dispose();
  });

  it("còn khối rảnh thì chuyến mới đặt mây ngay, khối cũ giữ nguyên tại chỗ rồi tự về pool", () => {
    const scene = new Scene();
    const clouds = createTransitionClouds({ seed: 1, particleDensity: 1 });
    clouds.showExit(requestIn(scene));
    clouds.follow(START_CAMERA, 0, 0);
      clouds.follow(BESIDE_CAMERA, 0, 0);
    clouds.adoptCovering();
    clouds.showExit(requestIn(scene));
    expect(shownBanks(scene)).toBe(2);
    clouds.follow(FAR_CAMERA, 0, 0);
    clouds.follow(FAR_CAMERA, RETIRE_FADE_SEC + FRAME_SEC, 0);
    expect(shownBanks(scene)).toBe(1);
    clouds.dispose();
  });
});
