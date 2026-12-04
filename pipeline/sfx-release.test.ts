import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EdlSfxEvent } from "@/lib/crew/edl";
import { generatedSfxTrack, warmSfxRelease } from "./sfx-release";

const mocks = vi.hoisted(() => ({
  command: vi.fn(),
  duration: vi.fn(),
  ffmpeg: vi.fn(),
  gpuQuota: vi.fn(),
  queueSfxGeneration: vi.fn(),
  runSfxQueue: vi.fn(),
}));
vi.mock("node:child_process", () => ({
  execFile: (file: string, args: string[], _options: unknown, callback: (error: Error | null, output?: unknown) => void) => {
    Promise.resolve().then(() => mocks.command(file, args)).then((stdout) => callback(null, { stdout }), callback);
  },
}));
vi.mock("./kaggle", () => ({ gpuQuota: mocks.gpuQuota }));
vi.mock("./ffmpeg", async (load) => ({ ...(await load<typeof import("./ffmpeg")>()), duration: mocks.duration, ffmpeg: mocks.ffmpeg }));
vi.mock("./sfx-library", async (load) => ({
  ...(await load<typeof import("./sfx-library")>()),
  queueSfxGeneration: mocks.queueSfxGeneration,
  runSfxQueue: mocks.runSfxQueue,
}));

let dir: string;
const drum: EdlSfxEvent = { at: 1.5, duration: 0.7, gain: 0.2, type: "drum" };
const missing: EdlSfxEvent = { at: 3, duration: 1, gain: 0.15, type: "shout" };

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "sfx-release-test-"));
  vi.stubEnv("AUDIOLDM_SFX", "1");
  vi.stubEnv("GITHUB_ACTIONS", "true");
  vi.stubEnv("GH_TOKEN", "test");
  vi.stubEnv("GITHUB_REPOSITORY", "example/example");
  mocks.ffmpeg.mockImplementation((args: string[]) => writeFile(args.at(-1)!, "wav"));
  mocks.duration.mockResolvedValue(1);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  await rm(dir, { recursive: true, force: true });
});

describe("generatedSfxTrack", () => {
  it("defaults to the existing render without touching the release", async () => {
    vi.stubEnv("AUDIOLDM_SFX", "");
    expect(await generatedSfxTrack({ dir, events: [drum], seconds: 5 })).toBeNull();
    expect(mocks.command).not.toHaveBeenCalled();
  });

  it("synthesizes scene effects at their EDL timestamp when the sample library is offline", async () => {
    vi.stubEnv("AUDIOLDM_SFX", "");
    const rain: EdlSfxEvent = { type: "rain", duration: 2, at: 1, gain: 0.15 };
    const mix = await generatedSfxTrack({ dir, events: [rain], seconds: 5, synthesizeMissing: true });
    expect(mix?.covered.has(rain)).toBe(true);
    expect(mocks.command).not.toHaveBeenCalled();
    expect(mocks.ffmpeg.mock.calls[0][0]).toContainEqual(expect.stringContaining("adelay=1000:all=1,volume=0.15"));
  });

  it("reuses a downloaded asset and reports only the events it actually mixed", async () => {
    mocks.command.mockImplementation(async (_file, args: string[]) => {
      const name = args[args.indexOf("--pattern") + 1];
      if (name.includes("-shout-")) throw new Error("missing asset");
      await writeFile(path.join(args[args.indexOf("--dir") + 1], name), "wav");
      return "";
    });
    const events = [drum, missing];
    const first = await generatedSfxTrack({ dir, events, seconds: 5 });
    const second = await generatedSfxTrack({ dir, events, seconds: 5 });
    expect(first?.covered).toEqual(new Set([drum]));
    expect(second?.file).toBe(first?.file);
    const downloadedDrums = mocks.command.mock.calls.filter(([, args]) => (args as string[]).some((arg) => arg.startsWith("sfx-drum-")));
    expect(downloadedDrums).toHaveLength(1);
    expect(mocks.ffmpeg).toHaveBeenCalledTimes(1);
    expect(mocks.ffmpeg.mock.calls[0][0]).toContainEqual(expect.stringContaining("adelay=1500:all=1,volume=0.2"));
  });
});

describe("warmSfxRelease", () => {
  it("checks weekly GPU quota before kicking off any generation", async () => {
    mocks.command.mockResolvedValue("");
    mocks.gpuQuota.mockResolvedValue({ usedSeconds: 71, totalSeconds: 100 });
    await warmSfxRelease();
    expect(mocks.runSfxQueue).not.toHaveBeenCalled();
    expect(mocks.queueSfxGeneration).not.toHaveBeenCalled();
  });

  it("queues missing catalog entries for one batch", async () => {
    mocks.command.mockResolvedValue("");
    mocks.gpuQuota.mockResolvedValue({ usedSeconds: 0, totalSeconds: 100 });
    mocks.runSfxQueue.mockResolvedValue({ reason: null });
    mocks.duration.mockRejectedValue(new Error("no generated file"));
    await warmSfxRelease();
    expect(mocks.queueSfxGeneration).toHaveBeenCalledWith(expect.any(String), "drum", expect.stringContaining("drum"));
    expect(mocks.runSfxQueue).toHaveBeenCalledTimes(1);
  });
});
