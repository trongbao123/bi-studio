import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RenderedScene } from "./history-scene";
import type { Shot } from "@/lib/story/storyboard";

// `readSceneResult` gọi `duration()` (ffprobe thật) để loại mp4 dở dang — giả để test không cần ffmpeg cài sẵn
// và tự chọn được số giây trả về cho từng kịch bản (hợp lệ / lỗi / 0 giây).
const fakeDuration = vi.hoisted(() => ({ fn: vi.fn(async () => 5) }));
vi.mock("./ffmpeg", () => ({ duration: fakeDuration.fn }));

const { historySceneBudgetMs, historySceneBudgetStartedAt, outOfBudget, readSceneResult, sceneArtifactPaths, sceneFingerprint, writeSceneResult } = await import("./history-scene-store");

const shot = (over: Partial<Shot> = {}): Shot => ({ kind: "art", from: 1, to: 3, start: 5, end: 10, camera: "hold", sfx: [], ...over });

describe("sceneArtifactPaths", () => {
  it("đúng quy ước scene-NNN/scene.mp4 + scene.json hiện có", () => {
    expect(sceneArtifactPaths("/render/history-1", 0)).toEqual({
      mp4: path.join("/render/history-1", "scene-000", "scene.mp4"),
      json: path.join("/render/history-1", "scene-000", "scene.json"),
    });
    expect(sceneArtifactPaths("/render/history-1", 42)).toEqual({
      mp4: path.join("/render/history-1", "scene-042", "scene.mp4"),
      json: path.join("/render/history-1", "scene-042", "scene.json"),
    });
  });
});

describe("outOfBudget", () => {
  it("chưa quá ngân sách thì false, qua ngưỡng thì true", () => {
    expect(outOfBudget({ startedAt: 1000, budgetMs: 500, now: 1000 })).toBe(false);
    expect(outOfBudget({ startedAt: 1000, budgetMs: 500, now: 1499 })).toBe(false);
    expect(outOfBudget({ startedAt: 1000, budgetMs: 500, now: 1500 })).toBe(true);
    expect(outOfBudget({ startedAt: 1000, budgetMs: 500, now: 2000 })).toBe(true);
  });
});

describe("historySceneBudgetMs (I2 review round 1 — gác chắn env rác)", () => {
  const MINUTE_MS = 60_000;
  afterEach(() => vi.unstubAllEnvs());

  it("rỗng/chưa đặt → mặc định 230 phút", () => {
    vi.stubEnv("HISTORY_SCENE_BUDGET_MINUTES", "");
    expect(historySceneBudgetMs()).toBe(230 * MINUTE_MS);
  });

  it("rác không parse được số → mặc định 230 phút", () => {
    vi.stubEnv("HISTORY_SCENE_BUDGET_MINUTES", "abc");
    expect(historySceneBudgetMs()).toBe(230 * MINUTE_MS);
  });

  it("\"0\" (hoặc số ≤ 0) → mặc định 230 phút, không ép lên 30", () => {
    vi.stubEnv("HISTORY_SCENE_BUDGET_MINUTES", "0");
    expect(historySceneBudgetMs()).toBe(230 * MINUTE_MS);
  });

  it("vượt trần → kẹp xuống 260 phút (review round 3: dưới trần timeout 300 phút của bước dựng)", () => {
    vi.stubEnv("HISTORY_SCENE_BUDGET_MINUTES", "9999");
    expect(historySceneBudgetMs()).toBe(260 * MINUTE_MS);
  });

  it("hợp lệ trong [30,260] → giữ nguyên", () => {
    vi.stubEnv("HISTORY_SCENE_BUDGET_MINUTES", "120");
    expect(historySceneBudgetMs()).toBe(120 * MINUTE_MS);
  });

  it("dưới 30 (nhưng > 0) → kẹp lên 30 phút", () => {
    vi.stubEnv("HISTORY_SCENE_BUDGET_MINUTES", "5");
    expect(historySceneBudgetMs()).toBe(30 * MINUTE_MS);
  });
});

describe("historySceneBudgetStartedAt (I4 review round 1 — đo từ lúc tiến trình bắt đầu)", () => {
  it("là một mốc CỐ ĐỊNH (nạp module), không phải performance.now() tại lúc gọi — nhỏ hơn mọi 'now' sau đó", () => {
    const startedAt = historySceneBudgetStartedAt();
    expect(historySceneBudgetStartedAt()).toBe(startedAt); // gọi lại vẫn ra đúng mốc cũ, không tính lại
    expect(startedAt).toBeLessThanOrEqual(performance.now());
  });
});

describe("sceneFingerprint (C2 review round 1)", () => {
  it("lấy đúng kind/from/to/start/end, làm tròn giây 2 số lẻ", () => {
    expect(sceneFingerprint(shot({ kind: "map", from: 2, to: 4, start: 1.006, end: 9.996 }))).toEqual({
      kind: "map", from: 2, to: 4, start: 1.01, end: 10,
    });
  });
});

describe("readSceneResult + writeSceneResult", () => {
  let dir = "";
  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "history-scene-store-"));
    fakeDuration.fn.mockReset();
    fakeDuration.fn.mockResolvedValue(5);
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  async function writeScene(index: number, mp4Bytes: number, fingerprint?: ReturnType<typeof sceneFingerprint>, result?: RenderedScene) {
    const paths = sceneArtifactPaths(dir, index);
    await mkdir(path.dirname(paths.mp4), { recursive: true });
    await writeFile(paths.mp4, Buffer.alloc(mp4Bytes, "x"));
    if (fingerprint && result) await writeSceneResult(paths, fingerprint, result);
    return paths;
  }

  const fp = sceneFingerprint(shot());

  it("mp4 + metadata hợp lệ + vân tay khớp + ảnh ghi công còn trên đĩa → trả lại đúng kind/images đã ghi công", async () => {
    const imageFile = path.join(dir, "art-0.jpg");
    await writeFile(imageFile, "ảnh");
    const scene: RenderedScene = { kind: "art", images: [{ file: imageFile, title: "File:A.jpg", url: "u", license: "CC BY-SA", artist: "X", synthetic: false }], transientFailure: false };
    const paths = await writeScene(0, 2048, fp, scene);
    expect(await readSceneResult(paths, fp)).toEqual(scene);
  });

  it("MINOR review round 2: ảnh ghi công (images[].file) không còn trên đĩa → coi như cache hỏng, null (dựng lại cảnh)", async () => {
    const scene: RenderedScene = { kind: "art", images: [{ file: path.join(dir, "art-mất-rồi.jpg"), title: "File:A.jpg", url: "u", license: "CC BY-SA", artist: "X", synthetic: false }], transientFailure: false };
    const paths = await writeScene(0, 2048, fp, scene);
    expect(await readSceneResult(paths, fp)).toBeNull();
  });

  it("vân tay KHÔNG khớp (giọng đọc đổi làm cues lệch, shot khác) → null, dựng lại (C2)", async () => {
    const scene: RenderedScene = { kind: "art", images: [], transientFailure: false };
    const paths = await writeScene(0, 2048, fp, scene);
    const changed = sceneFingerprint(shot({ start: fp.start + 1, end: fp.end + 1 }));
    expect(await readSceneResult(paths, changed)).toBeNull();
  });

  it("chưa dựng (không có file nào) → null, không ném", async () => {
    const paths = sceneArtifactPaths(dir, 0);
    expect(await readSceneResult(paths, fp)).toBeNull();
  });

  it("mp4 dở dang (job bị kill — quá nhỏ) → null dù metadata hợp lệ", async () => {
    const paths = await writeScene(0, 10, fp, { kind: "card", images: [], transientFailure: false });
    expect(await readSceneResult(paths, fp)).toBeNull();
  });

  it("mp4 đủ lớn nhưng duration() không đọc được (hỏng giữa chừng) → null", async () => {
    fakeDuration.fn.mockRejectedValue(new Error("ffprobe lỗi"));
    const paths = await writeScene(0, 2048, fp, { kind: "card", images: [], transientFailure: false });
    expect(await readSceneResult(paths, fp)).toBeNull();
  });

  it("duration() trả 0 giây (file rỗng về mặt media) → null", async () => {
    fakeDuration.fn.mockResolvedValue(0);
    const paths = await writeScene(0, 2048, fp, { kind: "card", images: [], transientFailure: false });
    expect(await readSceneResult(paths, fp)).toBeNull();
  });

  it("scene.json hỏng (JSON lỗi) → null, không ném — cảnh đó dựng lại, không giết cả job", async () => {
    const paths = await writeScene(0, 2048);
    await writeFile(paths.json, "{không phải json");
    await expect(readSceneResult(paths, fp)).resolves.toBeNull();
  });

  it("scene.json thiếu field bắt buộc (không có shotFingerprint/kind/images) → null", async () => {
    const paths = await writeScene(0, 2048);
    await writeFile(paths.json, JSON.stringify({ images: [] }));
    expect(await readSceneResult(paths, fp)).toBeNull();
  });

  it("images có phần tử sai kiểu (không đủ field ArtImage) → null, không cast mù", async () => {
    const paths = await writeScene(0, 2048);
    await writeFile(paths.json, JSON.stringify({ shotFingerprint: fp, kind: "art", images: [{ file: "a.jpg" }] }));
    expect(await readSceneResult(paths, fp)).toBeNull();
  });

  it("kind không thuộc enum Shot hợp lệ → null", async () => {
    const paths = await writeScene(0, 2048);
    await writeFile(paths.json, JSON.stringify({ shotFingerprint: fp, kind: "video", images: [] }));
    expect(await readSceneResult(paths, fp)).toBeNull();
  });

  it("writeSceneResult ghi file đọc lại được bằng readSceneResult, không cất transientFailure", async () => {
    const paths = await writeScene(0, 2048);
    const scene: RenderedScene = { kind: "map", images: [], transientFailure: false };
    await writeSceneResult(paths, fp, scene);
    expect(await readSceneResult(paths, fp)).toEqual(scene);
    expect(JSON.parse(await (await import("node:fs/promises")).readFile(paths.json, "utf8")).shotFingerprint).toEqual(fp);
    expect((await stat(paths.json)).isFile()).toBe(true);
  });
});
