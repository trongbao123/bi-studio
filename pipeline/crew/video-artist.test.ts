import { copyFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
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

  it("sends the ambient motion prompt read from the prompt store", async () => {
    await runVideoArtist(input());
    const submitted = mocks.render.mock.calls[0][0] as { jobs: { prompt: string }[] };
    expect(submitted.jobs[0].prompt.startsWith("[crew.ambient_motion]")).toBe(true);
  });

  it("reuses the decoded clip for matching still bytes, even when GPU quota is now unavailable", async () => {
    const first = await runVideoArtist(input());
    mocks.quota.mockResolvedValue(null);
    const retry = await runVideoArtist(input());
    expect(first).toEqual(retry);
    expect(retry.size).toBe(1);
    expect(mocks.render).toHaveBeenCalledTimes(1);
  });

  it("keeps the same effective seed for a shot after reorder and a partial batch", async () => {
    type SubmittedJob = { id: number; file: string; seed?: number };
    const submitted: { bytes: string; seed: number; id: number }[] = [];
    const second = path.join(dir, "second.jpg");
    const uncached = path.join(dir, "uncached");
    await writeFile(second, "source B");
    mocks.render.mockImplementation(async ({ dir: staged, jobs }: { dir: string; jobs: SubmittedJob[] }) => {
      const clips = new Map<number, string>();
      for (const job of jobs) {
        const bytes = await readFile(job.file, "utf8");
        submitted.push({ bytes, seed: job.seed ?? 42 + job.id * 7, id: job.id });
        // While the first batch runs, only A completes. B is then retried as a sole miss.
        if (mocks.render.mock.calls.length === 1 && bytes === "source B") continue;
        const file = path.join(staged, `clip-${job.id}.mp4`);
        await writeFile(file, "clip bytes");
        clips.set(job.id, file);
      }
      return { clips };
    });
    const frames = [{ shotId: "s0001", jpg: frame }, { shotId: "s0002", jpg: second }];
    const shots = [...edl.shots, { ...edl.shots[0], shotId: "s0002" }];
    const request = { ...input(), edl: { ...edl, shots }, limit: 2, frames };
    await runVideoArtist(request);
    await runVideoArtist(request);
    await runVideoArtist({ ...request, dir: uncached, edl: { ...edl, shots: [...shots].reverse() } });
    const results = submitted.filter(({ bytes }) => bytes === "source B");
    expect(results.map(({ id }) => id)).toEqual([1, 0, 0]);
    expect(new Set(results.map(({ seed }) => seed)).size).toBe(1);
  });

  it("does not remap a clip to newer bytes at the same still path", async () => {
    const first = await runVideoArtist(input());
    await writeFile(frame, "source B");
    const retry = await runVideoArtist(input());
    expect(first.get("s0001")).not.toBe(retry.get("s0001"));
    expect(mocks.render).toHaveBeenCalledTimes(2);
  });
});
