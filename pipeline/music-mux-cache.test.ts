import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { muxFinalVideo } from "./render";

const calls = vi.hoisted(() => ({ ffmpeg: vi.fn() }));
vi.mock("./ffmpeg", async (load) => ({
  ...(await load<typeof import("./ffmpeg")>()),
  duration: vi.fn(async () => 600),
  ffmpeg: calls.ffmpeg,
}));
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

it("new CPU score invalidates retained final video and segmented mixed audio", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "music-mux-cache-"));
  vi.stubEnv("FINAL_PASS_SEGMENTS", "2");
  calls.ffmpeg.mockImplementation(async (args: string[]) => writeFile(args.at(-1)!, "audio/video"));
  const out = path.join(dir, "long.mp4");
  const input = {
    dir, out, silent: path.join(dir, "silent.mp4"),
    narration: { audio: path.join(dir, "voice.wav"), seconds: 600, cues: [] },
    w: 320, h: 180, fontSize: 20, marginV: 10, cacheKey: "same-scenes",
  };
  try {
    await muxFinalVideo({ ...input, music: path.join(dir, "life-score-library.m4a") });
    const firstKey = await readFile(`${out}.key`, "utf8");
    await muxFinalVideo({ ...input, music: path.join(dir, "life-score-cpu.m4a") });
    expect(await readFile(`${out}.key`, "utf8")).not.toBe(firstKey);
    const mixes = calls.ffmpeg.mock.calls.map(([args]) => args as string[]).filter(args => args.includes("-vn"));
    expect(mixes).toHaveLength(2);
    expect(mixes[0].at(-1)).not.toBe(mixes[1].at(-1));
    expect(mixes[1]).toContain(path.join(dir, "life-score-cpu.m4a"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
