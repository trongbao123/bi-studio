import { describe, expect, it } from "vitest";
import { CLOUD_LIFT, TRANSITION_SEC, cameraDrift, cameraFlight, cloudOpacity } from "@/lib/scene3d/xianxia/camera-flight";
import type { CameraStation } from "@/lib/scene3d/xianxia/realms/realm-contract";
import { TIEN_CANH_STATIONS } from "@/lib/scene3d/xianxia/realms/tien-canh-layout";

const FROM: CameraStation = { position: [18, 5, 32], target: [-4, 22, -62], fov: 40 };
const TO: CameraStation = { position: [-4, 60, -14], target: [-22, 34, -62], fov: 50 };
const NEAR_TO: CameraStation = { position: [18, 5, 37], target: [-4, 22, -62], fov: 44 };

const gap = (a: CameraStation, b: CameraStation): number =>
  Math.hypot(a.position[0] - b.position[0], a.position[1] - b.position[1], a.position[2] - b.position[2]);

describe("cameraFlight", () => {
  it("hằng số hợp đồng", () => {
    expect(TRANSITION_SEC).toBe(1.2);
    expect(CLOUD_LIFT).toBe(6);
  });

  it("u=0 là from, u=1 là to, ngoài [0,1] bị kẹp", () => {
    expect(cameraFlight(FROM, TO, 0)).toEqual(FROM);
    expect(cameraFlight(FROM, TO, -3)).toEqual(FROM);
    const end = cameraFlight(FROM, TO, 1);
    expect(gap(end, TO)).toBeLessThan(1e-9);
    expect(cameraFlight(FROM, TO, 7)).toEqual(end);
  });

  it("giữa đường cao hơn cả hai trạm ít nhất CLOUD_LIFT/2", () => {
    const mid = cameraFlight(FROM, TO, 0.5).position[1];
    expect(mid).toBeGreaterThanOrEqual(Math.max(FROM.position[1], TO.position[1]) + CLOUD_LIFT / 2);
    const low = TIEN_CANH_STATIONS["day-bien"];
    const high = TIEN_CANH_STATIONS["thu-cac"];
    expect(cameraFlight(low, high, 0.5).position[1]).toBeGreaterThanOrEqual(Math.max(low.position[1], high.position[1]) + CLOUD_LIFT / 2);
  });

  it("gần to hơn ở u=0.9 so với u=0.1, và về đúng to ở u=1", () => {
    expect(gap(cameraFlight(FROM, TO, 0.9), TO)).toBeLessThan(gap(cameraFlight(FROM, TO, 0.1), TO));
    expect(gap(cameraFlight(FROM, TO, 1), TO)).toBeLessThan(1e-9);
  });

  it("hai trạm cách 5 đơn vị vẫn ra đúng to ở u=1 và u=0.9 gần hơn u=0.1", () => {
    expect(gap(cameraFlight(FROM, NEAR_TO, 1), NEAR_TO)).toBeLessThan(1e-9);
    expect(gap(cameraFlight(FROM, NEAR_TO, 0.9), NEAR_TO)).toBeLessThan(gap(cameraFlight(FROM, NEAR_TO, 0.1), NEAR_TO));
    expect(cameraFlight(FROM, NEAR_TO, 0.5).position[1]).toBeGreaterThan(FROM.position[1] + CLOUD_LIFT / 2);
  });

  it("vị trí liên tục theo u", () => {
    const pairs: Array<[CameraStation, CameraStation]> = [[FROM, TO], [FROM, NEAR_TO]];
    for (const [a, b] of pairs) {
      const bound = (gap(a, b) + 2 * CLOUD_LIFT) * 0.05;
      for (let step = 0; step < 100; step += 1) {
        const first = cameraFlight(a, b, step / 100);
        const second = cameraFlight(a, b, (step + 1) / 100);
        expect(gap(first, second)).toBeLessThan(bound);
      }
    }
  });

  it("fov và điểm nhìn nội suy, ghi vào out khi được truyền", () => {
    const mid = cameraFlight(FROM, TO, 0.5);
    expect(mid.fov).toBeCloseTo(45, 6);
    expect(mid.target[0]).toBeCloseTo(-13, 6);
    const out: CameraStation = { position: [0, 0, 0], target: [0, 0, 0], fov: 0 };
    expect(cameraFlight(FROM, TO, 0.5, out)).toBe(out);
    expect(out).toEqual(mid);
  });

  it("không đổi from/to", () => {
    const snapshot = structuredClone(FROM);
    cameraFlight(FROM, TO, 0.4);
    expect(FROM).toEqual(snapshot);
  });
});

describe("NaN", () => {
  it("tiến độ NaN coi như 0", () => {
    expect(cameraFlight(FROM, TO, Number.NaN)).toEqual(FROM);
    expect(cloudOpacity(Number.NaN)).toBe(0);
  });
});

describe("cloudOpacity", () => {
  it("0 ở đầu, 1 ở giữa, về ~0 ở cuối", () => {
    expect(cloudOpacity(0)).toBe(0);
    expect(cloudOpacity(0.5)).toBeCloseTo(1, 12);
    expect(cloudOpacity(1)).toBeCloseTo(0, 12);
  });
});

describe("cameraDrift", () => {
  it("still trả đúng trạm", () => {
    expect(cameraDrift(FROM, 3.7, true)).toEqual(FROM);
  });

  it("động lệch ≤ 0.5, đổi theo thời gian và không đổi trạm gốc", () => {
    const snapshot = structuredClone(FROM);
    const samples = [0.3, 1.1, 2.9, 5.5, 8.2, 13].map((t) => cameraDrift(FROM, t, false));
    for (const sample of samples) expect(gap(sample, FROM)).toBeLessThanOrEqual(0.5);
    expect(gap(samples[0], samples[3])).toBeGreaterThan(1e-4);
    expect(FROM).toEqual(snapshot);
  });
});
