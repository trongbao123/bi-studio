import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { musicCpuBudgetMs, runMusicOnCpu } from "./music-cpu";

const worker = vi.hoisted(() => ({ spawn: vi.fn() }));
vi.mock("node:child_process", () => ({ spawn: worker.spawn }));
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

describe("CPU music budget", () => {
  it.each([[undefined, 30], ["", 30], ["rác", 30], ["-1", 30], ["0", 0], ["2", 2], ["45", 45]])("%s → %d minutes", (raw, minutes) => {
    expect(musicCpuBudgetMs({ MUSIC_CPU_BUDGET_MINUTES: raw })).toBe(minutes * 60_000);
  });
  it("zero budget starts no dependency installation or worker", async () => {
    vi.stubEnv("MUSIC_CPU_BUDGET_MINUTES", "0");
    await expect(runMusicOnCpu({ dir: "/missing", jobs: [] })).resolves.toEqual(new Map());
  });
});


it("one timeout includes setup and retains only completed job WAVs after budget expiry", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "music-cpu-budget-"));
  const outputDir = path.join(dir, "cpu-output");
  await mkdir(outputDir);
  const file = path.join(outputDir, "music-a.wav");
  vi.stubEnv("MUSIC_CPU_BUDGET_MINUTES", "2");
  worker.spawn.mockImplementation(() => ({ once(event: string, listener: () => void) {
    if (event === "close") queueMicrotask(listener);
    return this;
  } }));
  try {
    await writeFile(file, "RIFF-completed");
    await writeFile(path.join(dir, "music-b.wav"), "partial-kaggle-download");
    await writeFile(path.join(outputDir, "music-b.partial.wav"), "partial-cpu-output");
    const jobs = ["a", "b"].map(key => ({ key, channel: "chuyen-doi", mood: "calm", prompt: "piano", seconds: 60 }));
    await expect(runMusicOnCpu({ dir, jobs })).resolves.toEqual(new Map([["a", file]]));
    expect(worker.spawn).toHaveBeenCalledWith("timeout", ["--kill-after=5s", "120s", "bash", "scripts/music-cpu.sh", path.join(dir, "cpu-jobs.json"), outputDir], { stdio: "inherit" });
    expect(JSON.parse(await readFile(path.join(dir, "cpu-jobs.json"), "utf8")).budget_seconds).toBe(120);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
