import { Scene, Vector3, type Mesh, type ShaderMaterial } from "three";
import { describe, expect, it } from "vitest";
import { RETIRE_FADE_SEC } from "@/lib/scene3d/xianxia/cloud-bank";
import type { Vec3 } from "@/lib/scene3d/xianxia/flight-path";
import type { CameraStation } from "@/lib/scene3d/xianxia/realms/realm-contract";
import { apexCloudSpot, CLOUD_POOL_SIZE, createTransitionClouds, exitCloudSpot, type ExitCloudRequest } from "@/lib/scene3d/xianxia/world-clouds";

const FAR_CAMERA: Vec3 = [0, 0, 500];
const FRAME_SEC = 1 / 60;
const station = (x: number): CameraStation => ({ position: [x, 0, 0], target: [x, 0, -10], fov: 50 });
const APEX: Vec3 = apexCloudSpot(station(0), station(100)).center;
const START_CAMERA: Vec3 = [APEX[0], APEX[1], APEX[2] + 60];
/** Cạnh lõi: ngoài bán kính lõi (không bao camera) nhưng khối đã hiện đủ. */
const BESIDE_CAMERA: Vec3 = [APEX[0], APEX[1], APEX[2] + 6];
/** Lõi tăng tối đa mỗi khung 60 Hz khi khối được đặt muộn (hiện dần trong ≈ RETIRE_FADE_SEC). */
const MAX_CORE_RISE_PER_FRAME = 0.2;
const POSITION_TOLERANCE = 1e-6;
/** Khối đặt muộn nằm xa các khối đã nghỉ hưu để lõi của chúng không lẫn vào số đo. */
const LATE_OFFSET = 5000;
const LATE_APEX: Vec3 = apexCloudSpot(station(LATE_OFFSET), station(LATE_OFFSET + 100)).center;
const styleOf = { veil: [0.1, 0.1, 0.1], veilRim: [1, 1, 1], keyLight: [0, 1, 0] } as const;

function requestIn(scene: Scene, kind: ExitCloudRequest["kind"] = "local", offset = 0): ExitCloudRequest {
  return { kind, from: station(offset), to: station(offset + 100), scene, style: { veil: [...styleOf.veil], veilRim: [...styleOf.veilRim], keyLight: [...styleOf.keyLight] } };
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

/** Độ đục lõi lớn nhất trong các khối đang hiện của `scene`. */
const strongestCore = (scene: Scene): number =>
  Math.max(0, ...scene.children.filter((child) => child.name === "cloud-bank" && child.visible).map((bank) => ((bank.getObjectByName("cloud-core") as Mesh).material as ShaderMaterial).uniforms.uCoreOpacity.value as number));

function exhaustPool(clouds: ReturnType<typeof createTransitionClouds>, scene: Scene): void {
  for (let cycle = 0; cycle < CLOUD_POOL_SIZE; cycle += 1) {
    clouds.showExit(requestIn(scene));
    clouds.follow(START_CAMERA, 0, 0);
    clouds.follow(BESIDE_CAMERA, 0, 0);
    clouds.adoptCovering();
  }
}

describe("pool khối mây cạn", () => {
  it("N11: chuyến khác cõi không bao giờ hoãn khối exit — lấy khối nghỉ hưu mờ nhất, khối nằm đúng chỗ exitCloudSpot", () => {
    const scene = new Scene();
    const clouds = createTransitionClouds({ seed: 1, particleDensity: 1 });
    exhaustPool(clouds, scene);
    clouds.showExit(requestIn(scene, "cross"));
    const spot = exitCloudSpot(station(0));
    const placed = scene.children.filter((child) => child.name === "cloud-bank" && child.visible && child.position.distanceTo(new Vector3(...spot.center)) < POSITION_TOLERANCE);
    expect(placed).toHaveLength(1);
    clouds.dispose();
  });

  it("N11: chuyến cùng cõi đặt muộn khi camera đã trong lõi: lõi hiện dần, không bật từ 0 lên tối đa trong một khung", () => {
    const scene = new Scene();
    const clouds = createTransitionClouds({ seed: 1, particleDensity: 1 });
    exhaustPool(clouds, scene);
    clouds.showExit(requestIn(scene, "local", LATE_OFFSET));
    let placedAt = Number.NaN;
    let previous = 0;
    let peak = 0;
    for (let frame = 1; frame < 120; frame += 1) {
      const t = frame * FRAME_SEC;
      clouds.follow(LATE_APEX, t, 0.5);
      const core = strongestCore(scene);
      if (Number.isNaN(placedAt) && core > 0) placedAt = frame;
      if (!Number.isNaN(placedAt)) {
        expect(core - previous, `khung ${frame}`).toBeLessThanOrEqual(MAX_CORE_RISE_PER_FRAME);
        peak = Math.max(peak, core);
      }
      previous = core;
    }
    expect(peak).toBe(1);
    clouds.dispose();
  });
});
