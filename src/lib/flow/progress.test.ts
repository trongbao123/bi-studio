import { describe, expect, it } from "vitest";
import { i2vSubtitle, kaggleNow, normalizeMeta, normalizeProgress, type VideoProgress } from "./progress";

describe("kaggleNow", () => {
  const base: VideoProgress = {
    steps: { i2v: { state: "run", log: [], long: { done: 0, total: 6 } } },
    i2v: { stage: "running", clips: [{ scene: 0, motion: "a", ok: true }, { scene: 3, motion: "b", ok: true }, { scene: 5, motion: "c" }] },
  };
  it("đang chạy: đếm clip đã xong theo log, tổng theo bước", () => {
    expect(kaggleNow(base)).toEqual({ done: 2, total: 6, stage: "running" });
  });
  it("không chạy hoặc chưa có bước thì null", () => {
    expect(kaggleNow({ ...base, steps: { i2v: { state: "done", log: [] } } })).toBeNull();
    expect(kaggleNow({ steps: {} })).toBeNull();
    expect(kaggleNow(null)).toBeNull();
  });
});

describe("i2vSubtitle", () => {
  it("chữ theo giai đoạn", () => {
    expect(i2vSubtitle("run", "queued", 0, 6)).toBe("chờ GPU Kaggle");
    expect(i2vSubtitle("run", "download", 6, 6)).toBe("đang tải clip về");
    expect(i2vSubtitle("error", "running", 0, 6)).toBe("lỗi → dùng ảnh tĩnh");
  });
});

describe("normalizeProgress", () => {
  it("steps null / không phải object → {}", () => {
    expect(normalizeProgress({ steps: null }).steps).toEqual({});
    expect(normalizeProgress({ steps: [] }).steps).toEqual({});
    expect(normalizeProgress(null)).toEqual({ steps: {} });
    expect(normalizeProgress("x")).toEqual({ steps: {} });
  });
  it("log undefined / null / {} → []", () => {
    const p = normalizeProgress({ steps: { tts: { state: "run" }, images: { state: "run", log: null }, video: { state: "run", log: {} } } });
    expect(p.steps.tts?.log).toEqual([]);
    expect(p.steps.images?.log).toEqual([]);
    expect(p.steps.video?.log).toEqual([]);
  });
  it("log giữ dòng hợp lệ, bỏ dòng thiếu at/text", () => {
    const p = normalizeProgress({ steps: { tts: { state: "done", log: [{ at: "a", text: "b" }, { at: "a" }, null, { text: "x" }] } } });
    expect(p.steps.tts?.log).toEqual([{ at: "a", text: "b" }]);
  });
  it("scenes / i2v.clips sai kiểu → mảng rỗng; không có thì giữ không có", () => {
    const p = normalizeProgress({ steps: {}, scenes: { long: {}, short: null }, i2v: { stage: "running", clips: "x" } });
    expect(p.scenes).toEqual({ long: [], short: [] });
    expect(p.i2v).toEqual({ stage: "running", clips: [] });
    expect(normalizeProgress({ steps: {} }).scenes).toBeUndefined();
  });
});

describe("normalizeMeta", () => {
  it("seo.titleOptions / keywords không phải mảng → []", () => {
    const m = normalizeMeta({ title: "t", seo: { titleOptions: {}, keywords: null } });
    expect(m.seo).toEqual({ titleOptions: [], keywords: [] });
    expect((m as { tags?: unknown }).tags).toEqual([]);
  });
  it("null giữ null; mảng hợp lệ giữ nguyên", () => {
    expect(normalizeMeta(null)).toBeNull();
    expect(normalizeMeta({ tags: ["a"], seo: { titleOptions: [{ title: "x", score: 1 }, 5] } })).toEqual({
      tags: ["a"], seo: { titleOptions: [{ title: "x", score: 1 }] }, title: "", description: "", shortTitle: "", shortDescription: "",
    });
  });
});

describe("meta dở (video lịch sử chỉ có historyCredits)", () => {
  it("normalizeMeta điền chuỗi rỗng, hasSeoMeta = false, chấm SEO không ném lỗi", async () => {
    const { normalizeMeta, hasSeoMeta } = await import("./progress");
    const { scoreMeta } = await import("./seo");
    const m = normalizeMeta({ historyCredits: { images: [] } } as Record<string, unknown>) as Record<string, unknown>;
    expect(m.title).toBe("");
    expect(m.tags).toEqual([]);
    expect(hasSeoMeta(m as { title: string })).toBe(false);
    expect(() => scoreMeta(m as never, "Sử Ký")).not.toThrow();
    expect(hasSeoMeta({ title: "Quang Trung" })).toBe(true);
  });
});
