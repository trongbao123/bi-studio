import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RenderedScene } from "./history-scene";

// `readSceneResult` gọi `duration()` (ffprobe thật) để loại mp4 dở dang — giả để test không cần ffmpeg cài sẵn
// và tự chọn được số giây trả về cho từng kịch bản (hợp lệ / lỗi / 0 giây).
const fakeDuration = vi.hoisted(() => ({ fn: vi.fn(async () => 5) }));
vi.mock("./ffmpeg", () => ({ duration: fakeDuration.fn }));

const { outOfBudget, readSceneResult, sceneArtifactPaths, writeSceneResult } = await import("./history-scene-store");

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
    expect(outOfBudget(1000, 500, 1000)).toBe(false);
    expect(outOfBudget(1000, 500, 1499)).toBe(false);
    expect(outOfBudget(1000, 500, 1500)).toBe(true);
    expect(outOfBudget(1000, 500, 2000)).toBe(true);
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

  async function writeScene(index: number, mp4Bytes: number, result?: RenderedScene) {
    const paths = sceneArtifactPaths(dir, index);
    await mkdir(path.dirname(paths.mp4), { recursive: true });
    await writeFile(paths.mp4, Buffer.alloc(mp4Bytes, "x"));
    if (result) await writeSceneResult(paths, result);
    return paths;
  }

  it("mp4 + metadata hợp lệ → trả lại đúng kind/images đã ghi công", async () => {
    const scene: RenderedScene = { kind: "art", images: [{ file: "a.jpg", title: "File:A.jpg", url: "u", license: "CC BY-SA", artist: "X", synthetic: false }] };
    const paths = await writeScene(0, 2048, scene);
    expect(await readSceneResult(paths)).toEqual(scene);
  });

  it("chưa dựng (không có file nào) → null, không ném", async () => {
    const paths = sceneArtifactPaths(dir, 0);
    expect(await readSceneResult(paths)).toBeNull();
  });

  it("mp4 dở dang (job bị kill — quá nhỏ) → null dù metadata hợp lệ", async () => {
    const paths = await writeScene(0, 10, { kind: "card", images: [] });
    expect(await readSceneResult(paths)).toBeNull();
  });

  it("mp4 đủ lớn nhưng duration() không đọc được (hỏng giữa chừng) → null", async () => {
    fakeDuration.fn.mockRejectedValue(new Error("ffprobe lỗi"));
    const paths = await writeScene(0, 2048, { kind: "card", images: [] });
    expect(await readSceneResult(paths)).toBeNull();
  });

  it("duration() trả 0 giây (file rỗng về mặt media) → null", async () => {
    fakeDuration.fn.mockResolvedValue(0);
    const paths = await writeScene(0, 2048, { kind: "card", images: [] });
    expect(await readSceneResult(paths)).toBeNull();
  });

  it("scene.json hỏng (JSON lỗi) → null, không ném — cảnh đó dựng lại, không giết cả job", async () => {
    const paths = await writeScene(0, 2048);
    await writeFile(paths.json, "{không phải json");
    await expect(readSceneResult(paths)).resolves.toBeNull();
  });

  it("scene.json thiếu field bắt buộc (không có kind/images) → null", async () => {
    const paths = await writeScene(0, 2048);
    await writeFile(paths.json, JSON.stringify({ images: [] }));
    expect(await readSceneResult(paths)).toBeNull();
  });

  it("writeSceneResult ghi file đọc lại được bằng readSceneResult", async () => {
    const paths = await writeScene(0, 2048);
    const scene: RenderedScene = { kind: "map", images: [] };
    await writeSceneResult(paths, scene);
    expect(await readSceneResult(paths)).toEqual(scene);
    expect((await stat(paths.json)).isFile()).toBe(true);
  });
});
