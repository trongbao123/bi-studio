import { copyFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { StoryboardSegment } from "@/lib/storyboard/storyboard.types";
import { ffmpeg, ffmpegBytes } from "./ffmpeg";

const SPRITE_ASSET_ID = 66;
const SOURCE_ASSET_ID = 55;
const EXPECTED_WIDTH = 3200;
const EXPECTED_HEIGHT = 180;
const RAW_PIXEL_BYTES = 3;
const VIDEO_SECONDS = 30;

const { uploaded } = vi.hoisted(() => ({ uploaded: { file: "" } }));
/** Giữ bản sao ảnh lưới vì `buildStoryboard` dọn thư mục khung sau khi upload. */
vi.mock("./release", () => ({
  uploadAsset: async (_videoId: number, _releaseId: number, file: string) => {
    uploaded.file = path.join(path.dirname(path.dirname(file)), "kept-sprite.jpg");
    await copyFile(file, uploaded.file);

    return 66;
  },
}));
vi.mock("@/db", () => ({
  db: () => ({ update: () => ({ set: () => ({ where: () => ({ returning: async () => [{ id: 1 }] }) }) }) }),
}));

import { buildStoryboard } from "./storyboard";

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "storyboard-ffmpeg-"));
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("storyboard bằng ffmpeg thật", () => {
  it("video màu 30 giây, 3 đoạn → lưới 3200x180, ô thiếu để đen", async () => {
    const video = path.join(dir, "long.mp4");
    await ffmpeg(["-f", "lavfi", "-i", `color=c=red:s=640x360:r=10:d=${VIDEO_SECONDS}`, "-pix_fmt", "yuv420p", video]);
    const segments: StoryboardSegment[] = [0, 1, 2].map((i) => ({ i, start: i * 10, end: i * 10 + 10, text: "" }));

    const index = await buildStoryboard({ videoId: 1, releaseId: 1, videoFile: video, sourceAssetId: SOURCE_ASSET_ID, segments, dir });

    expect(index?.spriteAssetId).toBe(SPRITE_ASSET_ID);
    const raw = await ffmpegBytes(["-i", uploaded.file, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
    expect(raw.length).toBe(EXPECTED_WIDTH * EXPECTED_HEIGHT * RAW_PIXEL_BYTES);
    const pixelAt = (x: number) => raw.subarray(x * RAW_PIXEL_BYTES, x * RAW_PIXEL_BYTES + RAW_PIXEL_BYTES);
    expect(pixelAt(100)[0]).toBeGreaterThan(150);
    expect(pixelAt(EXPECTED_WIDTH - 100)[0]).toBeLessThan(40);
  });
});
