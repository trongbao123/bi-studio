import { describe, expect, it } from "vitest";
import { defaultEdl, shotIdOf, type DirectorShot, type Edl } from "./edl";
import { evaluateLesson, findDrops, isAnalysisSettled, narrationAround, shotAt, trialSize } from "./analyst";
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

/** Truyện 5 đoạn dài bằng nhau (mỗi đoạn 120 ký tự) — vị trí ký tự = tỉ lệ × 600. */
const PARAGRAPH_LENGTH = 120;
const PARAGRAPHS = Array.from({ length: 5 }, (_, i) => `Đoạn ${i + 1} `.padEnd(PARAGRAPH_LENGTH, "x"));
const CONTENT = PARAGRAPHS.join("\n\n");
const DURATION = 1000;
const NO_NARRATION_SOURCE = { edlShot: null, director: null };

describe("narrationAround — ước lượng theo tỉ lệ từ nội dung chương", () => {
  const estimate = (at: number, chapterContent = CONTENT, durationSec = DURATION) => narrationAround({ at, durationSec, chapterContent, ...NO_NARRATION_SOURCE });

  it("giây 0 → đoạn đầu và đoạn kế (không có đoạn trước)", () => {
    const result = estimate(0);
    expect(result?.source).toBe("estimated");
    expect(result?.text).toBe(`${PARAGRAPHS[0]}\n\n${PARAGRAPHS[1]}`);
  });

  it("giữa video → đoạn giữa kèm 1 đoạn trước và 1 đoạn sau", () => {
    expect(estimate(500)?.text).toBe(PARAGRAPHS.slice(1, 4).join("\n\n"));
  });

  it("giây cuối → đoạn cuối kèm đoạn trước (không có đoạn sau)", () => {
    expect(estimate(DURATION)?.text).toBe(`${PARAGRAPHS[3]}\n\n${PARAGRAPHS[4]}`);
  });

  it("vượt thời lượng → kẹp về đoạn cuối", () => {
    expect(estimate(DURATION * 2)?.text).toBe(estimate(DURATION)?.text);
  });

  it("chương chỉ xuống dòng đơn (AI viết) → vẫn chọn đoạn quanh vị trí 74%, không trả phần mở đầu", () => {
    const singleNewlineContent = Array.from({ length: 200 }, (_, i) => `Dòng số ${i} ${"lời kể ".repeat(10)}`).join("\n");
    const text = estimate(4000, singleNewlineContent, 5400)?.text ?? "";
    expect(text).toContain("Dòng số 148 ");
    expect(text).not.toContain("Dòng số 0 ");
  });

  it("nội dung chỉ 1 đoạn đủ dài → trả đúng đoạn đó", () => {
    expect(estimate(300, PARAGRAPHS[0])?.text).toBe(PARAGRAPHS[0]);
  });

  it("đoạn quá dài → cắt đoạn trích để prompt không phình", () => {
    const longParagraph = "y".repeat(10_000);
    expect(estimate(300, longParagraph)?.text.length).toBeLessThan(2_000);
  });

  it("nội dung rỗng, toàn khoảng trắng hoặc quá ngắn → không có nguồn", () => {
    expect(estimate(300, "")).toBeNull();
    expect(estimate(300, "  \n\n  ")).toBeNull();
    expect(estimate(300, "Quá ngắn")).toBeNull();
  });

  it("thời lượng video không có (0) → không ước lượng", () => {
    expect(estimate(300, CONTENT, 0)).toBeNull();
  });
});

describe("narrationAround — thứ tự ưu tiên nguồn", () => {
  const edlShot = defaultEdl([{ id: shotIdOf(0), start: 0, end: 1000 }], "chuyen-doi").shots[0];
  const director = { shots: [{ id: shotIdOf(0), start: 0, end: 1000 }], narrationByShotId: { [shotIdOf(0)]: "Lời kể của shot" } };

  it("có shot EDL và lời kể của shot đó → nguồn edl", () => {
    expect(narrationAround({ at: 400, durationSec: DURATION, edlShot, director, chapterContent: CONTENT })).toEqual({ source: "edl", text: "Lời kể của shot" });
  });

  it("không EDL nhưng shot director phủ mốc giây → nguồn director", () => {
    expect(narrationAround({ at: 400, durationSec: DURATION, edlShot: null, director, chapterContent: CONTENT })).toEqual({ source: "director", text: "Lời kể của shot" });
  });

  it("shot director không phủ mốc giây → rơi xuống ước lượng", () => {
    expect(narrationAround({ at: 5000, durationSec: DURATION * 10, edlShot: null, director, chapterContent: CONTENT })?.source).toBe("estimated");
  });

  it("shot có nhưng không có lời kể → rơi xuống ước lượng", () => {
    const silent = { ...director, narrationByShotId: {} };
    expect(narrationAround({ at: 400, durationSec: DURATION, edlShot, director: silent, chapterContent: CONTENT })?.source).toBe("estimated");
  });

  it("mở đầu trailer của director: mốc giây nằm trong mở đầu → không lấy shot director", () => {
    const withColdOpen = { ...director, coldOpenSeconds: 60 };
    expect(narrationAround({ at: 30, durationSec: DURATION, edlShot: null, director: withColdOpen, chapterContent: "" })).toBeNull();
  });

  it("không nguồn nào → null", () => {
    expect(narrationAround({ at: 400, durationSec: DURATION, edlShot: null, director: null, chapterContent: "" })).toBeNull();
  });
});

describe("isAnalysisSettled — video đã phân tích xong chưa", () => {
  const drops = (drop: number) => [{ at: 400, drop, shotId: null }];

  it("lượt cũ có điểm rơi >= 0,15 mà chưa có narrationSource → chưa xong (xét lại)", () => {
    expect(isAnalysisSettled({ youtubeId: "a", drops: drops(0.2) })).toBe(false);
  });

  it("đã ghi narrationSource (kể cả null) → xong, không xét lại lần nữa", () => {
    expect(isAnalysisSettled({ youtubeId: "a", drops: drops(0.2), narrationSource: "estimated" })).toBe(true);
    expect(isAnalysisSettled({ youtubeId: "a", drops: drops(0.2), narrationSource: null })).toBe(true);
  });

  it("điểm rơi dưới ngưỡng → xong", () => {
    expect(isAnalysisSettled({ youtubeId: "a", belowThreshold: true, drops: drops(0.14) })).toBe(true);
  });

  it("output không có mảng điểm rơi → xong", () => {
    expect(isAnalysisSettled(null)).toBe(true);
    expect(isAnalysisSettled({ youtubeId: "a" })).toBe(true);
  });
});
