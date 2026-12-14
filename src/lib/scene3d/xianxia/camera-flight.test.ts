import { describe, expect, it } from "vitest";
import { CLOUD_LIFT, COMMIT_PROGRESS, CROSS_REALM_REACH, LOOK_BLEND, TRANSITION_SEC, cameraDrift, cameraFlight, crossRealmFlight, entryStation, exitStation, lookBlend } from "@/lib/scene3d/xianxia/camera-flight";
import { CLOUD_CORE_RADIUS } from "@/lib/scene3d/xianxia/cloud-bank";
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
    expect(crossRealmFlight(FROM, TO, Number.NaN)).toEqual(FROM);
    expect(lookBlend(Number.NaN)).toBe(0);
  });
});

const FAR_TO: CameraStation = { position: [5000, -300, 0], target: [5000, -280, -80], fov: 44 };
const LOOKING_UP: CameraStation = TIEN_CANH_STATIONS["tran-phap"];
const CROSS_PAIRS: Array<[string, CameraStation, CameraStation]> = [
  ["gần", FROM, TO],
  ["cách 5 000", FROM, FAR_TO],
  ["nhìn thẳng lên", LOOKING_UP, FAR_TO],
];
const CHAPTER_SAMPLES = 200;
const CORE_REACH = 0.6 * CLOUD_CORE_RADIUS;

describe("hằng số chuyển cảnh khác cõi", () => {
  it("giá trị hợp đồng", () => {
    expect(CROSS_REALM_REACH).toBe(12);
    expect(COMMIT_PROGRESS).toBe(0.5);
    expect(LOOK_BLEND).toEqual({ start: 0.42, end: 0.58 });
  });
});

describe("exitStation / entryStation", () => {
  it("exitStation lao CROSS_REALM_REACH theo hướng nhìn rồi nâng CLOUD_LIFT; giữ điểm nhìn và fov", () => {
    const exit = exitStation(FROM);
    const forward = [FROM.target[0] - FROM.position[0], FROM.target[1] - FROM.position[1], FROM.target[2] - FROM.position[2]];
    const length = Math.hypot(...forward);
    forward.forEach((component, axis) => {
      const lift = axis === 1 ? CLOUD_LIFT : 0;
      expect(exit.position[axis]).toBeCloseTo(FROM.position[axis] + (component / length) * CROSS_REALM_REACH + lift, 9);
    });
    expect(exit.target).toEqual(FROM.target);
    expect(exit.fov).toBe(FROM.fov);
  });

  it("entryStation lùi CROSS_REALM_REACH khỏi trạm đích rồi nâng CLOUD_LIFT; camera ở đó nhìn về phía trạm đích", () => {
    const entry = entryStation(TO);
    const forward = [TO.target[0] - TO.position[0], TO.target[1] - TO.position[1], TO.target[2] - TO.position[2]];
    const length = Math.hypot(...forward);
    forward.forEach((component, axis) => {
      const lift = axis === 1 ? CLOUD_LIFT : 0;
      expect(entry.position[axis]).toBeCloseTo(TO.position[axis] - (component / length) * CROSS_REALM_REACH + lift, 9);
    });
    expect(entry.target).toEqual(TO.target);
  });

  it("ghi vào out khi truyền và không đổi đầu vào", () => {
    const snapshot = structuredClone(FROM);
    const out: CameraStation = { position: [0, 0, 0], target: [0, 0, 0], fov: 0 };
    expect(exitStation(FROM, out)).toBe(out);
    expect(entryStation(FROM, out)).toBe(out);
    expect(FROM).toEqual(snapshot);
  });
});

describe("crossRealmFlight: hai chặng, đổi chặng ở u = COMMIT_PROGRESS", () => {
  it.each(CROSS_PAIRS)("u=0 là from, u=1 là to (trạm %s)", (_label, from, to) => {
    expect(gap(crossRealmFlight(from, to, 0), from)).toBeLessThan(1e-9);
    expect(gap(crossRealmFlight(from, to, 1), to)).toBeLessThan(1e-9);
  });

  it.each(CROSS_PAIRS)("chặng 1 (u < 0,5) ở gần from, chặng 2 (u ≥ 0,5) ở gần to, dù to cách xa (trạm %s)", (_label, from, to) => {
    const reach = CROSS_REALM_REACH + CLOUD_LIFT + 1;
    for (let step = 0; step <= CHAPTER_SAMPLES; step += 1) {
      const u = step / CHAPTER_SAMPLES;
      const pose = crossRealmFlight(from, to, u);
      if (u < COMMIT_PROGRESS) expect(gap(pose, from), `u=${u}`).toBeLessThanOrEqual(reach);
      else expect(gap(pose, to), `u=${u}`).toBeLessThanOrEqual(reach);
    }
  });

  it.each(CROSS_PAIRS)("liên tục trong từng chặng (trạm %s)", (_label, from, to) => {
    const bound = (CROSS_REALM_REACH + 2 * CLOUD_LIFT) * 0.05;
    for (let step = 0; step < CHAPTER_SAMPLES; step += 1) {
      const u = step / CHAPTER_SAMPLES;
      const next = (step + 1) / CHAPTER_SAMPLES;
      const sameChapter = u < COMMIT_PROGRESS === next < COMMIT_PROGRESS;
      if (!sameChapter) continue;
      expect(gap(crossRealmFlight(from, to, u), crossRealmFlight(from, to, next)), `u=${u}`).toBeLessThan(bound);
    }
  });

  it.each(CROSS_PAIRS)("đổi chặng đúng ở u = 0,5: ngay dưới đó camera sát exitStation, đúng tại đó ở entryStation (trạm %s)", (_label, from, to) => {
    expect(gap(crossRealmFlight(from, to, COMMIT_PROGRESS - 1e-9), exitStation(from))).toBeLessThan(1e-6);
    expect(gap(crossRealmFlight(from, to, COMMIT_PROGRESS), entryStation(to))).toBeLessThan(1e-6);
  });

  it.each(CROSS_PAIRS)("look chỉ đổi khi camera đã trong lõi mây: u trong [start; 0,5) gần exitStation, u trong [0,5; end] gần entryStation (trạm %s)", (_label, from, to) => {
    const exit = exitStation(from);
    const entry = entryStation(to);
    for (let step = 0; step <= CHAPTER_SAMPLES; step += 1) {
      const u = LOOK_BLEND.start + ((LOOK_BLEND.end - LOOK_BLEND.start) * step) / CHAPTER_SAMPLES;
      const pose = crossRealmFlight(from, to, u);
      const anchor = u < COMMIT_PROGRESS ? exit : entry;
      expect(gap(pose, anchor), `u=${u}`).toBeLessThanOrEqual(CORE_REACH);
    }
  });

  it("không đổi from/to", () => {
    const snapshot = structuredClone([FROM, TO]);
    crossRealmFlight(FROM, TO, 0.3);
    expect([FROM, TO]).toEqual(snapshot);
  });
});

describe("lookBlend", () => {
  it("0 trước LOOK_BLEND.start, 1 sau LOOK_BLEND.end, 0,5 ở giữa, không giảm", () => {
    expect(lookBlend(0)).toBe(0);
    expect(lookBlend(LOOK_BLEND.start)).toBe(0);
    expect(lookBlend(LOOK_BLEND.end)).toBe(1);
    expect(lookBlend(1)).toBe(1);
    expect(lookBlend(COMMIT_PROGRESS)).toBeCloseTo(0.5, 12);
    let previous = 0;
    for (let step = 0; step <= 100; step += 1) {
      const weight = lookBlend(step / 100);
      expect(weight).toBeGreaterThanOrEqual(previous - 1e-12);
      previous = weight;
    }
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
