import { copyFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Edl } from "@/lib/crew/edl";
import { runVideoArtist } from "./video-artist";

const mocks = vi.hoisted(() => ({ quota: vi.fn(), render: vi.fn(), duration: vi.fn() }));
vi.mock("../kaggle", () => ({
  gpuQuota: mocks.quota,
  kaggleAuth: () => ({ username: "test", token: "test" }),
  runI2v: mocks.render,
}));
vi.mock("../ffmpeg", async (load) => ({ ...(await load<typeof import("../ffmpeg")>()), duration: mocks.duration }));
vi.mock("../i2v", () => ({ prepareClipImage: copyFile }));

let dir: string;
let frame: string;
const edl = { shots: [{ shotId: "s0001", emphasis: ["hero_clip"] }] } as Edl;
const input = () => ({ edl, limit: 1, frames: [{ shotId: "s0001", jpg: frame }], videoId: 1, dir });

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "crew-artist-test-"));
  frame = path.join(dir, "still.jpg");
  await writeFile(frame, "source A");
  mocks.quota.mockResolvedValue({ totalSeconds: 108_000, usedSeconds: 100 });
  mocks.duration.mockResolvedValue(4);
  mocks.render.mockImplementation(async ({ dir: staged }: { dir: string }) => {
    const file = path.join(staged, "clip-0.mp4");
    await writeFile(file, "clip bytes");
    return { clips: new Map([[0, file]]) };
  });
});

afterEach(async () => {
  vi.resetAllMocks();
  await rm(dir, { recursive: true, force: true });
});

describe("Video Artist", () => {
  it("leaves optional GPU work off when the quota cannot be read", async () => {
    mocks.quota.mockResolvedValue(null);
    expect((await runVideoArtist(input())).size).toBe(0);
    expect(mocks.render).not.toHaveBeenCalled();
  });

  it("reuses the decoded clip for matching still bytes, even when GPU quota is now unavailable", async () => {
    const first = await runVideoArtist(input());
    mocks.quota.mockResolvedValue(null);
    const retry = await runVideoArtist(input());
    expect(first).toEqual(retry);
    expect(retry.size).toBe(1);
    expect(mocks.render).toHaveBeenCalledTimes(1);
  });

  it("does not remap a clip to newer bytes at the same still path", async () => {
    const first = await runVideoArtist(input());
    await writeFile(frame, "source B");
    const retry = await runVideoArtist(input());
    expect(first.get("s0001")).not.toBe(retry.get("s0001"));
    expect(mocks.render).toHaveBeenCalledTimes(2);
  });
});
