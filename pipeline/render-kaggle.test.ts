import { describe, expect, it } from "vitest";
import { defaultEdl, shotIdOf, type DirectorShot } from "@/lib/crew/edl";
import { buildRenderManifest, estimateRenderMinutes, maxWaitMinutes, renderEngine, renderFallbackLocal, renderTimeoutMinutes, shouldRenderOnKaggle, videoBitrate } from "./render-kaggle";
import { buildTimeline, planLongShots } from "./render-timeline";

const gate = { engine: "kaggle" as const, parallax: false, hasClips: false, seconds: 5400, hook: false, progressBar: false };

describe("renderEngine / shouldRenderOnKaggle", () => {
  it("mặc định local, giá trị lạ cũng local", () => {
    expect(renderEngine({})).toBe("local");
    expect(renderEngine({ RENDER_ENGINE: "gpu" })).toBe("local");
    expect(renderEngine({ RENDER_ENGINE: " Kaggle " })).toBe("kaggle");
  });

  it("chỉ video dài thường đi Kaggle", () => {
    expect(shouldRenderOnKaggle(gate)).toBe(true);
    expect(shouldRenderOnKaggle({ ...gate, engine: "local" })).toBe(false);
    expect(shouldRenderOnKaggle({ ...gate, parallax: true })).toBe(false);
    expect(shouldRenderOnKaggle({ ...gate, hasClips: true })).toBe(false);
    expect(shouldRenderOnKaggle({ ...gate, hook: true })).toBe(false);
    expect(shouldRenderOnKaggle({ ...gate, progressBar: true })).toBe(false);
    expect(shouldRenderOnKaggle({ ...gate, seconds: 299 })).toBe(false);
    expect(shouldRenderOnKaggle({ ...gate, seconds: 300 })).toBe(true);
  });
});

describe("renderFallbackLocal", () => {
  it("runner GitHub: không rơi về ffmpeg CPU (video về queued)", () => {
    expect(renderFallbackLocal({ GITHUB_ACTIONS: "true", RUNNER_ENVIRONMENT: "github-hosted" })).toBe(false);
  });
  it("RENDER_FALLBACK=local, self-hosted, hoặc chạy tay ngoài Actions thì được", () => {
    expect(renderFallbackLocal({ GITHUB_ACTIONS: "true", RENDER_FALLBACK: "local" })).toBe(true);
    expect(renderFallbackLocal({ GITHUB_ACTIONS: "true", RUNNER_ENVIRONMENT: "self-hosted" })).toBe(true);
    expect(renderFallbackLocal({})).toBe(true);
  });
});

describe("bitrate / ước phút / hạn chờ", () => {
  it("video ngắn: trần 5 Mbps; 90 phút: hạ để file ≤ ~1,8 GB", () => {
    expect(videoBitrate(600)).toBe(5_000_000);
    const bps = videoBitrate(5400);
    expect(bps).toBeLessThan(2_600_000);
    expect(((bps + 192_000) * 5400) / 8).toBeLessThanOrEqual(1.9 * 1024 ** 3);
  });
  it("90 phút ≈ 162.000 khung → ước ~27 phút GPU, hạn kernel trong [60,300]", () => {
    expect(estimateRenderMinutes(162_000)).toBe(27);
    expect(renderTimeoutMinutes(162_000)).toBe(60);
    expect(renderTimeoutMinutes(100)).toBe(60);
    expect(renderTimeoutMinutes(10_000_000)).toBe(300);
  });
  it("RENDER_KAGGLE_MAX_WAIT_MINUTES mặc định 60, giá trị hỏng về 60", () => {
    expect(maxWaitMinutes({})).toBe(60);
    expect(maxWaitMinutes({ RENDER_KAGGLE_MAX_WAIT_MINUTES: "90" })).toBe(90);
    expect(maxWaitMinutes({ RENDER_KAGGLE_MAX_WAIT_MINUTES: "abc" })).toBe(60);
    expect(maxWaitMinutes({ RENDER_KAGGLE_MAX_WAIT_MINUTES: "-5" })).toBe(60);
  });
});

describe("buildRenderManifest", () => {
  const plan = planLongShots({ scenes: [{ start: 0, end: 16 }], actions: [false], shotSeconds: 8 });
  const base = { width: 1920, height: 1080, timeline: buildTimeline(plan), cues: [{ start: 0, end: 3, text: "Xin chào\nbạn nhé" }], burnText: true, fontSize: 62, marginV: 70, logoCrop: 0.93, sharpen: true, vignette: true, seconds: 16 };

  it("chữ karaoke theo từng từ, tổng cs = thời lượng câu", () => {
    const m = buildRenderManifest(base);
    expect(m.cues[0].words.map((w) => w[0])).toEqual(["Xin", "chào", "bạn", "nhé"]);
    expect(m.cues[0].words.reduce((n, w) => n + Number(w[1]), 0)).toBe(300);
    expect(m.timeline.totalFrames).toBe(480);
  });
  it("BURN_TEXT=0: không phụ đề, không thẻ tên", () => {
    const m = buildRenderManifest({ ...base, burnText: false, titleCard: { text: "T", start: 0, fontSize: 40 } });
    expect(m.cues).toEqual([]);
    expect(m.titleCard).toBeNull();
  });

  it("có EDL (Film Editor): timeline mang theo shots[].transition/zoom cho kernel đọc", () => {
    const directorShots: DirectorShot[] = [{ id: shotIdOf(0), start: 0, end: 16 }];
    const edl = defaultEdl(directorShots, "chuyen-doi");
    edl.shots[0] = { ...edl.shots[0], camera: { move: "push_in", zoomFrom: 1.0, zoomTo: 1.08 }, transitionIn: { type: "dip_black", seconds: 0.5 } };
    const editedPlan = planLongShots({ scenes: [{ start: 0, end: 16 }], actions: [false], shotSeconds: 8, edl });
    const m = buildRenderManifest({ ...base, timeline: buildTimeline(editedPlan) });
    expect(m.timeline.shots[0].transition).toBe("dip_black");
    expect(m.timeline.shots[0].zoom).toBeCloseTo(0.08);
  });

  // Fix round 1 (review 9d90709): EDL mặc định ("Film Editor lỗi/không chạy") phải ra manifest GIỐNG HỆT
  // manifest không-EDL — nếu không, mọi video chuyện đời bị đứng hình khi runFilmEditor lùi về defaultEdl.
  it("EDL mặc định ('chuyen-doi') → manifest y hệt manifest không EDL", () => {
    const scenes = [{ start: 0, end: 16 }, { start: 16, end: 40 }, { start: 40, end: 55 }];
    const directorShots: DirectorShot[] = scenes.map((sc, i) => ({ id: shotIdOf(i), start: sc.start, end: sc.end }));
    const edl = defaultEdl(directorShots, "chuyen-doi");
    const defaultEdlPlan = planLongShots({ scenes, actions: [false, false, false], shotSeconds: 8, edl });
    const noEdlPlan = planLongShots({ scenes, actions: [false, false, false], shotSeconds: 8 });
    const defaultEdlManifest = buildRenderManifest({ ...base, timeline: buildTimeline(defaultEdlPlan), seconds: 55 });
    const noEdlManifest = buildRenderManifest({ ...base, timeline: buildTimeline(noEdlPlan), seconds: 55 });
    expect(defaultEdlManifest).toEqual(noEdlManifest);
  });
});
