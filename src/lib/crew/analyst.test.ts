import { describe, expect, it } from "vitest";
import { defaultEdl, type DirectorShot, type Edl } from "./edl";
import { evaluateLesson, findDrops, shotAt, trialSize } from "./analyst";
import type { RetentionPoint } from "@/lib/youtube-analytics";

/** Đường cong giữ chân 101 điểm (ratio 0..1, step 0.01) — mượt, trừ một cú rơi `dropPct` đặt tại `atRatio`. */
function retentionCurveDroppingAt(atRatio: number, dropPct: number): RetentionPoint[] {
  const points: RetentionPoint[] = [];
  let watch = 1;
  for (let i = 0; i <= 100; i++) {
    const ratio = i / 100;
    if (Math.abs(ratio - atRatio) < 1e-9) watch -= dropPct;
    points.push({ ratio, watch, relative: 1 });
  }
  return points;
}

describe("findDrops", () => {
  it("tìm cú rơi 10% ở 40% thời lượng, at ≈ 0.40 * seconds", () => {
    const seconds = 1000;
    const drops = findDrops(retentionCurveDroppingAt(0.4, 0.1), seconds);
    expect(drops.length).toBeGreaterThan(0);
    // Cửa sổ dò rộng 5% thời lượng nên "at" rơi quanh mốc thật (≈ 0.40 * seconds), không khớp tuyệt đối từng giây.
    expect(drops[0].at).toBeGreaterThanOrEqual(0.35 * seconds);
    expect(drops[0].at).toBeLessThanOrEqual(0.4 * seconds);
    expect(drops[0].drop).toBeCloseTo(0.1, 2);
  });

  it("bỏ cú rơi trong 3% đầu video (rơi rụng tự nhiên)", () => {
    const seconds = 1000;
    // Rơi mạnh ở 1% (trong vùng bỏ) + rơi nhẹ ở 50% (ngoài vùng bỏ) — kết quả chỉ còn cú ở 50%.
    const points = retentionCurveDroppingAt(0.01, 0.3).map((p) => (Math.abs(p.ratio - 0.5) < 1e-9 ? { ...p, watch: p.watch - 0.05 } : p));
    const drops = findDrops(points, seconds, 5);
    for (const drop of drops) expect(drop.at).toBeGreaterThan(0.03 * seconds);
  });

  it("requires a measured endpoint five percent later, including at the end of the curve", () => {
    const point = (ratio: number, watch: number) => ({ ratio, watch, relative: 1 });
    expect(findDrops([point(0.10, 0.9), point(0.80, 0.4)], 100)).toEqual([]);
    expect(findDrops([point(0.98, 0.9), point(1, 0.4)], 100)).toEqual([]);
    expect(findDrops([point(0.80, 0.1), point(0.15, 0.5), point(0.10, 0.9)], 100))
      .toEqual([{ at: 10, drop: 0.4 }]);
  });

  it("topN giới hạn số điểm rơi trả về", () => {
    const seconds = 1000;
    const drops = findDrops(retentionCurveDroppingAt(0.4, 0.1), seconds, 1);
    expect(drops.length).toBeLessThanOrEqual(1);
  });
});

describe("shotAt", () => {
  const shots: DirectorShot[] = [
    { id: "s0000", start: 0, end: 10 },
    { id: "s0001", start: 10, end: 20 },
  ];
  const edl: Edl = defaultEdl(shots, "chuyen-doi");

  it("trả đúng shot EDL phủ mốc giây", () => {
    const shot = shotAt(edl, shots, 12);
    expect(shot?.shotId).toBe("s0001");
  });

  it("mốc giây ngoài mọi shot → null (shot unknown)", () => {
    expect(shotAt(edl, shots, 999)).toBeNull();
  });
});

describe("shotAt — mở đầu trailer (cold open, lịch sử)", () => {
  const shots: DirectorShot[] = [
    { id: "s0000", start: 0, end: 10 },
    { id: "s0001", start: 10, end: 20 },
  ];
  // `coldOpen` ghép 5s TRƯỚC shot đầu — giây tuyệt đối của video xuất bản lệch 5s so với mốc giây gốc của shots.
  const edlWithColdOpen: Edl = { ...defaultEdl(shots, "chuyen-doi"), coldOpen: { shotIds: ["s0001"], seconds: 5 } };

  it("mốc giây trong mở đầu (< coldOpen.seconds) → shot đầu của coldOpen.shotIds", () => {
    expect(shotAt(edlWithColdOpen, shots, 3)?.shotId).toBe("s0001");
  });

  it("mốc giây sau mở đầu → trừ coldOpen.seconds rồi tra như bình thường", () => {
    expect(shotAt(edlWithColdOpen, shots, 5 + 12)?.shotId).toBe("s0001"); // giây 12 gốc = s0001
  });

  it("chuyện đời không có mở đầu (coldOpen.seconds=0) → không lệch mốc giây", () => {
    const noColdOpen = defaultEdl(shots, "chuyen-doi");
    expect(shotAt(noColdOpen, shots, 12)?.shotId).toBe("s0001");
  });
});

describe("trialSize", () => {
  it("kênh ra ít (< 4 video/2 tuần) → N = 3", () => {
    expect(trialSize(2)).toBe(3);
  });

  it("kênh ra nhiều (≥ 4 video/2 tuần) → N = 5", () => {
    expect(trialSize(6)).toBe(5);
  });
});

describe("evaluateLesson", () => {
  it("sau tăng rõ (≥ 2 điểm %), đủ mẫu → active", () => {
    const result = evaluateLesson({ before: [40, 42], after: [45, 46], startedAt: new Date("2026-01-01"), now: new Date("2026-01-11"), n: 2 });
    expect(result.status).toBe("active");
    expect(result.fewSamples).toBe(false);
  });

  it("chưa đủ mẫu, còn trong 21 ngày → trial", () => {
    const result = evaluateLesson({ before: [40, 42], after: [40], startedAt: new Date("2026-01-01"), now: new Date("2026-01-11"), n: 2 });
    expect(result.status).toBe("trial");
    expect(result.fewSamples).toBe(false);
  });

  it("quá 21 ngày, 1 mẫu (sau không tăng rõ) → đánh giá luôn: retired, fewSamples: true", () => {
    // before trung bình 41, after chỉ có 1 mẫu = 40 → giảm 1 điểm % (< ngưỡng +2) nên chắc chắn retired.
    const result = evaluateLesson({ before: [40, 42], after: [40], startedAt: new Date("2026-01-01"), now: new Date("2026-01-26"), n: 2 });
    expect(result.status).toBe("retired");
    expect(result.fewSamples).toBe(true);
  });

  it("sau không tăng rõ → retired", () => {
    const result = evaluateLesson({ before: [40, 42], after: [41, 40], startedAt: new Date("2026-01-01"), now: new Date("2026-01-11"), n: 2 });
    expect(result.status).toBe("retired");
  });
});
