import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultEdl, shotIdOf, type DirectorShot } from "@/lib/crew/edl";

// packImages() dùng symlink (cần quyền Developer Mode/admin trên Windows) rồi gọi `tar` thật để đóng gói ảnh —
// test chỉ cần vượt qua bước này để tới logic quyết định session/attempts, không cần tar/symlink thật.
vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return { ...actual, symlink: (target: string, link: string) => actual.copyFile(target, link) };
});
vi.mock("node:child_process", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:child_process")>();
  return {
    ...actual,
    execFile: (...args: unknown[]) => {
      const cb = args[args.length - 1] as (e: null, r: { stdout: string; stderr: string }) => void;
      cb(null, { stdout: "", stderr: "" });
    },
  };
});

const kaggle = vi.hoisted(() => ({
  createDataset: vi.fn(),
  deleteDataset: vi.fn(),
  downloadTo: vi.fn(),
  gpuQuota: vi.fn(),
  kernelOutput: vi.fn(),
  pushKernel: vi.fn(),
  recordGpuUsage: vi.fn(),
  waitKernel: vi.fn(),
}));
vi.mock("./kaggle", () => ({
  ...kaggle,
  kaggleAuth: () => ({ username: "u", token: "t" }),
  queueTimeoutNotice: (minutes: number, fallback: string) => `Kaggle chưa cấp GPU sau ${minutes} phút — lùi về ${fallback}`,
}));

import { buildRenderManifest, estimateRenderMinutes, maxWaitMinutes, renderEngine, renderFallbackLocal, renderOnKaggle, renderTimeoutMinutes, shouldRenderOnKaggle, videoBitrate } from "./render-kaggle";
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
    expect(renderFallbackLocal({ GITHUB_ACTIONS: "true", RENDER_PER_CHANNEL: "3" })).toBe(true);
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

  it("grade EDL → timeline.shots[].grade (mọi shot của ảnh); neutral/không EDL → không có field", () => {
    const scenes = [{ start: 0, end: 16 }, { start: 16, end: 32 }];
    const directorShots: DirectorShot[] = scenes.map((sc, i) => ({ id: shotIdOf(i), start: sc.start, end: sc.end }));
    const edl = defaultEdl(directorShots, "chuyen-doi");
    edl.shots[0] = { ...edl.shots[0], grade: "night" };
    edl.shots[1] = { ...edl.shots[1], grade: "neutral" };
    const m = buildRenderManifest({ ...base, timeline: buildTimeline(planLongShots({ scenes, actions: [false, false], shotSeconds: 8, edl })) });
    expect(m.timeline.shots.map((sh) => sh.grade)).toEqual(["night", "night", undefined, undefined]);
    expect("grade" in m.timeline.shots[2]).toBe(false);
  });

  it("chuyển cảnh cắt (fade=0) → fadeInFrames 0, các cảnh nối khít không mất khung", () => {
    const scenes = [{ start: 0, end: 8 }, { start: 8, end: 16 }];
    const directorShots: DirectorShot[] = scenes.map((sc, i) => ({ id: shotIdOf(i), start: sc.start, end: sc.end }));
    const edl = defaultEdl(directorShots, "chuyen-doi");
    edl.shots[1] = { ...edl.shots[1], transitionIn: { type: "cut", seconds: 0 } };
    const m = buildRenderManifest({ ...base, timeline: buildTimeline(planLongShots({ scenes, actions: [false, false], shotSeconds: 8, edl })) });
    const [a, b] = m.timeline.shots;
    expect(b.fadeInFrames).toBe(0);
    expect(a.frames).toBe(b.startFrame - a.startFrame);
    expect(b.startFrame + b.frames).toBe(m.timeline.totalFrames);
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

describe("renderOnKaggle — hàng chờ GPU quá hạn (vòng 1 review)", () => {
  let dir: string;
  let req: Parameters<typeof renderOnKaggle>[0];

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "render-kaggle-queue-"));
    const img = path.join(dir, "img-0.jpg");
    const audio = path.join(dir, "mix.m4a");
    await writeFile(img, "jpg");
    await writeFile(audio, "m4a");
    const plan = planLongShots({ scenes: [{ start: 0, end: 16 }], actions: [false], shotSeconds: 8 });
    const manifest = buildRenderManifest({ width: 1920, height: 1080, timeline: buildTimeline(plan), cues: [], burnText: false, fontSize: 62, marginV: 70, logoCrop: 1, sharpen: false, vignette: false, seconds: 16 });
    req = { dir, out: path.join(dir, "out.mp4"), manifest, imageFiles: new Map([[0, img]]), audioFile: audio, fontFile: path.join(dir, "font.ttf"), seconds: 16 };
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    kaggle.createDataset.mockResolvedValue(undefined);
    kaggle.deleteDataset.mockResolvedValue(undefined);
    kaggle.recordGpuUsage.mockResolvedValue(undefined);
    kaggle.pushKernel.mockResolvedValue("https://www.kaggle.com/code/u/mts-render-run-x");
  });
  afterEach(() => {
    vi.restoreAllMocks();
    Object.values(kaggle).forEach((m) => m.mockReset());
  });

  it("queue-timeout KHÔNG tính vào attempts — lượt sau vẫn còn quyền thử dù đã 'quá hạn' 1 lần trước đó", async () => {
    kaggle.waitKernel.mockResolvedValueOnce({ phase: "queue-timeout", message: "", queueMinutes: 15 });
    await expect(renderOnKaggle(req)).rejects.toThrow(/chưa cấp GPU/);
    const afterFirst = JSON.parse(await readFile(path.join(dir, "kaggle-render.json"), "utf8"));
    expect(afterFirst.state).toBe("expired");
    expect(afterFirst.attempts).toBe(1);

    kaggle.waitKernel.mockResolvedValueOnce({ phase: "queue-timeout", message: "", queueMinutes: 15 });
    await expect(renderOnKaggle(req)).rejects.toThrow(/chưa cấp GPU/);
    const afterSecond = JSON.parse(await readFile(path.join(dir, "kaggle-render.json"), "utf8"));
    // KHÔNG tăng attempts (hàng chờ GPU là hạ tầng, không phải lượt dựng lỗi) — trước fix sẽ là 2 → kẹt vĩnh viễn.
    expect(afterSecond.attempts).toBe(1);
    expect(kaggle.pushKernel).toHaveBeenCalledTimes(2);
  });

  it("'queue-timeout' khác 'failed' thật: lỗi kernel thật vẫn tăng attempts như cũ và kẹt sau MAX_ATTEMPTS", async () => {
    kaggle.waitKernel.mockResolvedValue({ phase: "failed", message: "OOM" });
    await expect(renderOnKaggle(req)).rejects.toThrow(/kernel Kaggle lỗi/);
    await expect(renderOnKaggle(req)).rejects.toThrow(/kernel Kaggle lỗi/);
    await expect(renderOnKaggle(req)).rejects.toThrow(/đã dựng lỗi 2 lần/);
  });
});
