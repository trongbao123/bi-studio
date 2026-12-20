import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { musicCpuBudgetMs, musicEngine, runMusicOnCpu } from "./music-cpu";

const worker = vi.hoisted(() => ({ spawn: vi.fn(), notify: vi.fn() }));
vi.mock("node:child_process", () => ({ spawn: worker.spawn }));
vi.mock("@/lib/notify", () => ({ notify: worker.notify, escapeHtml: (text: string) => text.replace(/</g, "&lt;") }));
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); vi.restoreAllMocks(); });

type FakeExit = { code: number | null; stderr?: string; spawnError?: Error; elapsedMs?: number; withWav?: boolean };
/** Tiến trình giả: phát stderr rồi `close` với mã thoát cho trước, hoặc `error` khi không khởi động được. */
function fakeWorker({ code, stderr = "", spawnError, elapsedMs = 0 }: FakeExit) {
  const listeners: Record<string, (...args: unknown[]) => void> = {};
  const stderrListeners: Array<(chunk: Buffer) => void> = [];
  queueMicrotask(() => {
    if (spawnError) return listeners.error(spawnError);
    stderrListeners.forEach(listener => listener(Buffer.from(stderr)));
    vi.setSystemTime(Date.now() + elapsedMs);
    listeners.close(code, null);
  });
  return {
    stderr: { on: (_event: string, listener: (chunk: Buffer) => void) => { stderrListeners.push(listener); } },
    once(event: string, listener: (...args: unknown[]) => void) { listeners[event] = listener; return this; },
  };
}

describe("CPU music budget", () => {
  it.each([[undefined, 30], ["", 30], ["rác", 30], ["-1", 30], ["0", 0], ["2", 2], ["45", 45]])("%s → %d minutes", (raw, minutes) => {
    expect(musicCpuBudgetMs({ MUSIC_CPU_BUDGET_MINUTES: raw })).toBe(minutes * 60_000);
  });
  it.each([[undefined, 60], ["", 60], ["rác", 60], ["0", 0], ["90", 90]])("MUSIC_ENGINE=cpu, %s → %d minutes", (raw, minutes) => {
    expect(musicCpuBudgetMs({ MUSIC_ENGINE: "cpu", MUSIC_CPU_BUDGET_MINUTES: raw })).toBe(minutes * 60_000);
  });
  it("zero budget starts no dependency installation or worker", async () => {
    vi.stubEnv("MUSIC_CPU_BUDGET_MINUTES", "0");
    await expect(runMusicOnCpu({ dir: "/missing", jobs: [] })).resolves.toEqual(new Map());
  });
});

describe("MUSIC_ENGINE", () => {
  it.each([[undefined, "auto"], ["", "auto"], ["kaggle", "auto"], ["rác", "auto"], ["cpu", "cpu"], [" CPU ", "cpu"]])("%s → %s", (raw, engine) => {
    expect(musicEngine({ MUSIC_ENGINE: raw })).toBe(engine);
  });
});

it("one timeout includes setup and retains only completed job WAVs after budget expiry", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "music-cpu-budget-"));
  const outputDir = path.join(dir, "cpu-output");
  await mkdir(outputDir);
  const file = path.join(outputDir, "music-a.wav");
  vi.stubEnv("MUSIC_CPU_BUDGET_MINUTES", "2");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-12T00:00:00Z"));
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
    expect(worker.spawn).toHaveBeenCalledWith("timeout", ["--kill-after=5s", "120s", "bash", "scripts/music-cpu.sh", path.join(dir, "cpu-jobs.json"), outputDir], { stdio: ["inherit", "inherit", "pipe"] });
    expect(JSON.parse(await readFile(path.join(dir, "cpu-jobs.json"), "utf8")).budget_seconds).toBe(120);
    expect(JSON.parse(await readFile(path.join(dir, "cpu-jobs.json"), "utf8")).deadline_epoch).toBe(Date.parse("2026-12-12T00:00:00Z") / 1000 + 120);
  } finally {
    vi.useRealTimers();
    await rm(dir, { recursive: true, force: true });
  }
});

describe("lỗi cài đặt/sinh nhạc CPU phải lộ ra (AC-2, AC-3)", () => {
  const pipError = "ERROR: Cannot install ace-step==0.2.0 and numpy==1.26.4 because these package versions have conflicting dependencies.";
  async function runWith(exit: FakeExit) {
    const dir = await mkdtemp(path.join(tmpdir(), "music-cpu-fail-"));
    vi.stubEnv("MUSIC_CPU_BUDGET_MINUTES", "2");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-21T00:00:00Z"));
    if (exit.withWav) {
      await mkdir(path.join(dir, "cpu-output"));
      await writeFile(path.join(dir, "cpu-output", "music-a.wav"), "RIFF-ok");
    }
    worker.spawn.mockImplementation(() => fakeWorker(exit));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    try {
      const wavs = await runMusicOnCpu({ dir, jobs: [{ key: "a", channel: "chuyen-doi", mood: "calm", prompt: "piano", seconds: 60 }] });
      return { wavs, consoleError };
    } finally {
      vi.useRealTimers();
      await rm(dir, { recursive: true, force: true });
    }
  }

  it("AC-2: mã thoát ≠ 0 → console.error có đuôi stderr thật và notify đúng một lần", async () => {
    const { wavs, consoleError } = await runWith({ code: 1, stderr: `${"x".repeat(5000)}\n${pipError}` });
    expect(wavs.size).toBe(0);
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(String(consoleError.mock.calls[0].join(" "))).toContain(pipError);
    expect(worker.notify).toHaveBeenCalledTimes(1);
    expect(worker.notify.mock.calls[0][0]).toContain(pipError);
  });

  it("AC-2: đuôi stderr bị cắt, không gửi cả log dài", async () => {
    await runWith({ code: 1, stderr: `${"x".repeat(20_000)}${pipError}` });
    expect(worker.notify.mock.calls[0][0].length).toBeLessThan(3000);
  });

  it("AC-2: không khởi động được tiến trình → cũng báo lỗi và notify", async () => {
    const { consoleError } = await runWith({ code: null, spawnError: new Error("spawn timeout ENOENT") });
    expect(String(consoleError.mock.calls[0].join(" "))).toContain("spawn timeout ENOENT");
    expect(worker.notify).toHaveBeenCalledTimes(1);
  });

  it("AC-3: mã 0 và có WAV → không báo lỗi", async () => {
    const { wavs, consoleError } = await runWith({ code: 0, stderr: "pip noise", withWav: true });
    expect(wavs.size).toBe(1);
    expect(consoleError).not.toHaveBeenCalled();
    expect(worker.notify).not.toHaveBeenCalled();
  });

  it.each([[124], [137]])("AC-3: mã %d sau khi chạy đủ ngân sách 120 giây → hết giờ, không báo lỗi", async code => {
    const { consoleError } = await runWith({ code, stderr: "pip noise", elapsedMs: 120_000 });
    expect(consoleError).not.toHaveBeenCalled();
    expect(worker.notify).not.toHaveBeenCalled();
  });

  it.each([[137], [124]])("AC-2: mã %d thoát sớm (OOM-kill, chưa hết ngân sách) → báo lỗi và notify", async code => {
    const { consoleError } = await runWith({ code, stderr: "Killed", elapsedMs: 119_999 });
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(worker.notify).toHaveBeenCalledTimes(1);
  });

  it("AC-2: mã 0 nhưng không ra WAV nào (lỗi sinh bị run.py nuốt) → báo lỗi kèm đuôi stderr", async () => {
    const { wavs, consoleError } = await runWith({ code: 0, stderr: "RuntimeError: numba boom" });
    expect(wavs.size).toBe(0);
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(worker.notify).toHaveBeenCalledTimes(1);
    expect(worker.notify.mock.calls[0][0]).toContain("numba boom");
  });

  it("AC-2: notify ném lỗi cũng không làm hỏng kết quả", async () => {
    worker.notify.mockRejectedValue(new Error("telegram down"));
    await expect(runWith({ code: 1, stderr: pipError })).resolves.toBeDefined();
  });
});
