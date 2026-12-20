import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ffmpeg, ffmpegLog } from "./ffmpeg";
import { queueTimeoutMinutes } from "./kaggle";
import { masterMusicTrack, musicTrackPasses, warmMusicLibrary } from "./music-generate";
import { AI_MUSIC_ASSET_PREFIX } from "./music-tracks";

const mocks = vi.hoisted(() => ({
  addPendingTracks: vi.fn(),
  recordMusicGeneration: vi.fn(),
  runMusicOnCpu: vi.fn(),
  command: vi.fn(),
  createDataset: vi.fn(),
  deleteDataset: vi.fn(),
  deleteTimedOutKernel: vi.fn(),
  recordGpuUsage: vi.fn(),
  gpuQueueAvailable: vi.fn(),
  gpuQuota: vi.fn(),
  kernelOutput: vi.fn(),
  pushKernel: vi.fn(),
  readMusicLibrary: vi.fn(),
  waitKernel: vi.fn(),
}));
type ExecCallback = (error: Error | null, output?: unknown) => void;
/** Chỉ lệnh `gh` bị giả; ffmpeg/ffprobe chạy thật để kiểm hậu kỳ. Trả `{ stdout, stderr }` như `promisify(execFile)` thật. */
vi.mock("node:child_process", async (load) => {
  const actual = await load<typeof import("node:child_process")>();
  return {
    ...actual,
    execFile: (file: string, args: string[], ...rest: unknown[]) => {
      const callback = rest.at(-1) as ExecCallback;
      const options = rest.length > 1 ? rest[0] : undefined;
      if (file === "gh") {
        Promise.resolve().then(() => mocks.command(file, args)).then((stdout) => callback(null, { stdout }), callback);
        return;
      }
      actual.execFile(file, args, { ...(options as object) }, (error, stdout, stderr) => (error ? callback(error) : callback(null, { stdout, stderr })));
    },
  };
});
vi.mock("./music-cpu", async (importOriginal) => ({ ...await importOriginal<typeof import("./music-cpu")>(), runMusicOnCpu: mocks.runMusicOnCpu }));
vi.mock("./kaggle", async (load) => ({
  ...(await load<typeof import("./kaggle")>()),
  createDataset: mocks.createDataset,
  deleteDataset: mocks.deleteDataset,
  deleteTimedOutKernel: mocks.deleteTimedOutKernel,
  recordGpuUsage: mocks.recordGpuUsage,
  gpuQuota: mocks.gpuQuota,
  gpuQueueAvailable: mocks.gpuQueueAvailable,
  kernelOutput: mocks.kernelOutput,
  pushKernel: mocks.pushKernel,
  waitKernel: mocks.waitKernel,
}));
vi.mock("@/lib/music-library", async (load) => ({
  ...(await load<typeof import("@/lib/music-library")>()),
  addPendingTracks: mocks.addPendingTracks,
  recordMusicGeneration: mocks.recordMusicGeneration,
  readMusicLibrary: mocks.readMusicLibrary,
}));

const GOOD = { durationSec: 30, lufs: -18, truePeak: -1.5 };

describe("musicTrackPasses — thời lượng (AC-2; case 5)", () => {
  it.each([
    [29.9, false],
    [30, true],
    [31, true],
    [0, false],
  ])("%d giây → %s", (durationSec, expected) => {
    expect(musicTrackPasses({ ...GOOD, durationSec })).toBe(expected);
  });
});

describe("musicTrackPasses — độ ồn tích hợp −18 LUFS ±1 (AC-2; case 6)", () => {
  it.each([
    [-19.1, false],
    [-19, true],
    [-18, true],
    [-17, true],
    [-16.9, false],
  ])("%d LUFS → %s", (lufs, expected) => {
    expect(musicTrackPasses({ ...GOOD, lufs })).toBe(expected);
  });
});

describe("musicTrackPasses — đỉnh thật ≤ −1 dBTP (AC-2; case 6)", () => {
  it.each([
    [-1.5, true],
    [-1, true],
    [-0.9, false],
    [0, false],
  ])("%d dBTP → %s", (truePeak, expected) => {
    expect(musicTrackPasses({ ...GOOD, truePeak })).toBe(expected);
  });

  it("một tiêu chí rớt là rớt cả bài", () => {
    expect(musicTrackPasses({ durationSec: 29.9, lufs: -18, truePeak: -2 })).toBe(false);
    expect(musicTrackPasses({ durationSec: 40, lufs: -16.9, truePeak: -2 })).toBe(false);
    expect(musicTrackPasses({ durationSec: 40, lufs: -18, truePeak: -0.9 })).toBe(false);
  });

  it("số đo không hữu hạn (NaN/Infinity) bị loại", () => {
    expect(musicTrackPasses({ ...GOOD, lufs: Number.NaN })).toBe(false);
    expect(musicTrackPasses({ ...GOOD, durationSec: Number.NaN })).toBe(false);
    expect(musicTrackPasses({ ...GOOD, truePeak: Number.NaN })).toBe(false);
  });
});

describe("masterMusicTrack — hậu kỳ thật bằng ffmpeg (AC-2)", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "music-master-test-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("bài 40 giây ra file mp3 đạt AC-2 và số đo trả về khớp đo độc lập", async () => {
    const src = path.join(dir, "src.wav");
    const out = path.join(dir, "out.mp3");
    await ffmpeg(["-y", "-f", "lavfi", "-i", "sine=frequency=220:duration=40", "-af", "volume=0.9", src]);
    const measured = await masterMusicTrack({ src, out });
    expect(musicTrackPasses(measured)).toBe(true);
    expect(measured.durationSec).toBeGreaterThanOrEqual(30);
    const log = await ffmpegLog(["-i", out, "-af", "ebur128=peak=true:framelog=quiet", "-f", "null", "-"]);
    const integrated = Number(/I:\s+(-?[\d.]+) LUFS/.exec(log)?.[1]);
    const truePeak = Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(log.slice(log.lastIndexOf("True peak")))?.[1]);
    expect(integrated).toBeGreaterThanOrEqual(-19);
    expect(integrated).toBeLessThanOrEqual(-17);
    expect(truePeak).toBeLessThanOrEqual(-0.9);
  }, 60_000);

  it("bài 10 giây vẫn trả số đo thật (để musicTrackPasses loại), không ném", async () => {
    const src = path.join(dir, "short.wav");
    const out = path.join(dir, "short.mp3");
    await ffmpeg(["-y", "-f", "lavfi", "-i", "sine=frequency=220:duration=10", src]);
    const measured = await masterMusicTrack({ src, out });
    expect(measured.durationSec).toBeLessThan(30);
    expect(musicTrackPasses(measured)).toBe(false);
  }, 60_000);
});

describe("warmMusicLibrary — điều kiện chạy (AC-1; case 7)", () => {
  beforeEach(() => {
    vi.stubEnv("AI_MUSIC", "1");
    vi.stubEnv("GITHUB_ACTIONS", "true");
    vi.stubEnv("GH_TOKEN", "test");
    vi.stubEnv("GITHUB_REPOSITORY", "example/example");
    vi.stubEnv("KAGGLE_USERNAME", "tester");
    vi.stubEnv("KAGGLE_KEY", "key");
    vi.stubEnv("KAGGLE_API_TOKEN", "key");
    mocks.runMusicOnCpu.mockResolvedValue(new Map());
    mocks.recordMusicGeneration.mockResolvedValue(undefined);
    mocks.command.mockResolvedValue("");
    mocks.gpuQuota.mockResolvedValue({ usedSeconds: 0, totalSeconds: 100 });
    mocks.gpuQueueAvailable.mockReturnValue(true);
    mocks.readMusicLibrary.mockResolvedValue([]);
    mocks.addPendingTracks.mockResolvedValue(undefined);
    mocks.createDataset.mockResolvedValue(undefined);
    mocks.pushKernel.mockRejectedValue(new Error("dừng ở đây — chỉ kiểm có đẩy kernel hay không"));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetAllMocks();
  });

  async function run(): Promise<void> {
    await warmMusicLibrary().catch(() => undefined);
  }

  it("đối chứng: bật AI_MUSIC=1, GPU rảnh, thư viện trống → đẩy đúng MỘT kernel cho mọi mood thiếu", async () => {
    await run();
    expect(mocks.pushKernel).toHaveBeenCalledTimes(1);
  });

  it.each(["", "0", "true", "yes"])("case 7: AI_MUSIC=%j → không đẩy kernel, không hỏi quota", async (value) => {
    vi.stubEnv("AI_MUSIC", value);
    await run();
    expect(mocks.pushKernel).not.toHaveBeenCalled();
    expect(mocks.gpuQuota).not.toHaveBeenCalled();
    expect(mocks.addPendingTracks).not.toHaveBeenCalled();
  });

  it("case 7: GPU tuần dùng đúng 70% → không đẩy kernel", async () => {
    mocks.gpuQuota.mockResolvedValue({ usedSeconds: 70, totalSeconds: 100 });
    await run();
    expect(mocks.pushKernel).not.toHaveBeenCalled();
  });

  it("GPU tuần dùng trên 70% → không đẩy kernel", async () => {
    mocks.gpuQuota.mockResolvedValue({ usedSeconds: 71, totalSeconds: 100 });
    await run();
    expect(mocks.pushKernel).not.toHaveBeenCalled();
  });

  it("biên dưới: 69% vẫn chạy", async () => {
    mocks.gpuQuota.mockResolvedValue({ usedSeconds: 69, totalSeconds: 100 });
    await run();
    expect(mocks.pushKernel).toHaveBeenCalledTimes(1);
  });

  it("không đọc được quota → không đẩy kernel", async () => {
    mocks.gpuQuota.mockResolvedValue(null);
    await run();
    expect(mocks.pushKernel).not.toHaveBeenCalled();
  });

  it("hàng chờ GPU đã tắt (gpuQueueAvailable=false) → không đẩy kernel", async () => {
    mocks.gpuQueueAvailable.mockReturnValue(false);
    await run();
    expect(mocks.pushKernel).not.toHaveBeenCalled();
  });

  it("ngoài GitHub Actions (thiếu GITHUB_ACTIONS) → không đẩy kernel", async () => {
    vi.stubEnv("GITHUB_ACTIONS", "");
    await run();
    expect(mocks.pushKernel).not.toHaveBeenCalled();
  });

  it("AC-3: mọi mood đã đủ trần → không đẩy kernel", async () => {
    const full = ["calm", "tension", "elegy", "hope"].flatMap((mood) =>
      Array.from({ length: 3 }, (_, i) => ({ id: `${mood}${i}`, channel: "chuyen-doi", mood, status: "approved" })),
    );
    const fullHistory = ["calm", "march", "battle", "elegy"].flatMap((mood) =>
      Array.from({ length: 3 }, (_, i) => ({ id: `ls${mood}${i}`, channel: "lich-su", mood, status: "approved" })),
    );
    mocks.readMusicLibrary.mockImplementation(async (channel: string) => (channel === "chuyen-doi" ? full : fullHistory));
    await run();
    expect(mocks.pushKernel).not.toHaveBeenCalled();
  });

  it.each(["quota", "breaker", "error", "queue-timeout"])("%s → CPU → library on empty CPU", async (failure) => {
    if (failure === "quota") mocks.gpuQuota.mockResolvedValue(null);
    if (failure === "breaker") mocks.gpuQueueAvailable.mockReturnValue(false);
    if (failure === "queue-timeout") {
      mocks.pushKernel.mockResolvedValue("");
      mocks.waitKernel.mockResolvedValue({ phase: "queue-timeout", queueMinutes: 16 });
      mocks.deleteDataset.mockResolvedValue(undefined);
    }
    await warmMusicLibrary();
    expect(mocks.runMusicOnCpu).toHaveBeenCalledOnce();
    expect(mocks.recordMusicGeneration).toHaveBeenCalledWith(expect.objectContaining({ engines: [], libraryFallback: true }));
  });

  it("MUSIC_ENGINE=cpu → bỏ Kaggle hẳn (không đo quota, không đẩy kernel), sinh thẳng bằng CPU, bài dài 90 giây", async () => {
    vi.stubEnv("MUSIC_ENGINE", "cpu");
    await warmMusicLibrary();
    expect(mocks.gpuQuota).not.toHaveBeenCalled();
    expect(mocks.pushKernel).not.toHaveBeenCalled();
    expect(mocks.runMusicOnCpu).toHaveBeenCalledOnce();
    const { jobs: cpuJobs } = mocks.runMusicOnCpu.mock.calls[0][0] as { jobs: { seconds: number }[] };
    expect(cpuJobs.length).toBeGreaterThan(0);
    for (const job of cpuJobs) expect(job.seconds).toBe(90);
  });

  it("AC-2: runMusicOnCpu ném lỗi → console.error nêu lỗi thật, vẫn dùng thư viện hiện có", async () => {
    vi.stubEnv("MUSIC_ENGINE", "cpu");
    mocks.runMusicOnCpu.mockRejectedValue(new Error("mkdir EACCES cpu-output"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await warmMusicLibrary();
    expect(consoleError.mock.calls.map(call => call.join(" ")).join("\n")).toContain("mkdir EACCES cpu-output");
    expect(mocks.recordMusicGeneration).toHaveBeenCalledWith(expect.objectContaining({ engines: [], libraryFallback: true }));
    consoleError.mockRestore();
  });

  it("kernel lỗi → không ghi bài pending nào", async () => {
    await run();
    expect(mocks.addPendingTracks).not.toHaveBeenCalled();
  });
});

type JobsFile = { budget_seconds: number; items: { key: string; channel: string; mood: string; prompt: string; seconds: number }[] };

describe("warmMusicLibrary — mẻ nhỏ, kernel ra một phần (MAJOR 3)", () => {
  const KERNEL_TIMEOUT_SECONDS = 40 * 60;
  let wavBytes: Buffer;
  let wavDir: string;
  let jobs: JobsFile;

  beforeAll(async () => {
    wavDir = await mkdtemp(path.join(tmpdir(), "music-wav-test-"));
    const wav = path.join(wavDir, "raw.wav");
    await ffmpeg(["-y", "-f", "lavfi", "-i", "sine=frequency=220:duration=45", "-af", "volume=0.9", wav]);
    wavBytes = await readFile(wav);
  }, 60_000);
  afterAll(() => rm(wavDir, { recursive: true, force: true }));

  beforeEach(() => {
    vi.stubEnv("AI_MUSIC", "1");
    vi.stubEnv("GITHUB_ACTIONS", "true");
    vi.stubEnv("GH_TOKEN", "test");
    vi.stubEnv("GITHUB_REPOSITORY", "example/example");
    vi.stubEnv("KAGGLE_USERNAME", "tester");
    vi.stubEnv("KAGGLE_API_TOKEN", "key");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new Uint8Array(wavBytes), { status: 200 })));
    mocks.runMusicOnCpu.mockResolvedValue(new Map());
    mocks.recordMusicGeneration.mockResolvedValue(undefined);
    mocks.command.mockResolvedValue("");
    mocks.gpuQuota.mockResolvedValue({ usedSeconds: 0, totalSeconds: 100 });
    mocks.gpuQueueAvailable.mockReturnValue(true);
    mocks.readMusicLibrary.mockResolvedValue([]);
    mocks.addPendingTracks.mockResolvedValue(undefined);
    mocks.deleteDataset.mockResolvedValue(undefined);
    mocks.recordGpuUsage.mockResolvedValue(undefined);
    mocks.pushKernel.mockResolvedValue("https://kaggle.test/kernel");
    mocks.waitKernel.mockResolvedValue({ phase: "complete", message: "" });
    mocks.createDataset.mockImplementation(async (_auth: unknown, options: { files: { path: string }[] }) => {
      jobs = JSON.parse(await readFile(options.files[0].path, "utf8")) as JobsFile;
    });
    mocks.kernelOutput.mockImplementation(async () => ({ log: "", files: jobs.items.map(({ key }) => ({ fileName: `music-${key}.wav`, url: `https://kaggle.test/music-${key}.wav` })) }));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
    vi.restoreAllMocks();
  });

  function recorded() {
    return mocks.addPendingTracks.mock.calls.flatMap(([, tracks]) => tracks as { asset: string; status: string; id: string }[]);
  }

  it("thư viện trống (24 bài thiếu) chỉ đẩy tối đa 6 bài/lượt, mỗi bài ≥ 40 giây, có trần ngân sách kernel", async () => {
    mocks.waitKernel.mockResolvedValue({ phase: "failed", message: "dừng" });
    mocks.kernelOutput.mockResolvedValue({ log: "", files: [] });
    await warmMusicLibrary();
    expect(jobs.items).toHaveLength(6);
    for (const item of jobs.items) expect(item.seconds).toBeGreaterThanOrEqual(40);
    expect(jobs.budget_seconds).toBeGreaterThan(0);
    expect(jobs.budget_seconds).toBeLessThan(KERNEL_TIMEOUT_SECONDS);
    expect(new Set(jobs.items.map(({ key }) => key)).size).toBe(6);
    expect(mocks.pushKernel).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ timeoutMinutes: 40 }));
  });

  it("ưu tiên mood thiếu nhiều nhất khi vượt trần", async () => {
    const waiting = (mood: string, count: number) => Array.from({ length: count }, (_, i) => ({ id: `${mood}${i}`, channel: "chuyen-doi", mood, status: "pending" }));
    const fullHistory = ["calm", "march", "battle", "elegy"].flatMap((mood) =>
      Array.from({ length: 3 }, (_, i) => ({ id: `ls${mood}${i}`, channel: "lich-su", mood, status: "approved" })),
    );
    mocks.readMusicLibrary.mockImplementation(async (channel: string) => (channel === "chuyen-doi" ? [...waiting("tension", 2), ...waiting("calm", 2)] : fullHistory));
    mocks.kernelOutput.mockResolvedValue({ log: "", files: [] });
    mocks.waitKernel.mockResolvedValue({ phase: "failed", message: "dừng" });
    await warmMusicLibrary();
    const moods = jobs.items.map(({ mood }) => mood).sort();
    expect(moods).toEqual(["elegy", "elegy", "elegy", "hope", "hope", "hope"]);
  });

  it("kernel quá hạn nhưng đã ra một phần bài: lấy phần đã sinh, hậu kỳ, upload, ghi pending đúng số đó", async () => {
    mocks.waitKernel.mockResolvedValue({ phase: "timeout", message: "" });
    mocks.kernelOutput.mockImplementation(async () => ({
      log: "",
      files: jobs.items.slice(0, 2).map(({ key }) => ({ fileName: `music-${key}.wav`, url: `https://kaggle.test/music-${key}.wav` })),
    }));
    await warmMusicLibrary();
    const tracks = recorded();
    expect(tracks).toHaveLength(2);
    for (const track of tracks) {
      expect(track.status).toBe("pending");
      expect(track.asset.startsWith(AI_MUSIC_ASSET_PREFIX)).toBe(true);
    }
    expect(tracks.map(({ id }) => id).sort()).toEqual(jobs.items.slice(0, 2).map(({ key }) => key).sort());
  }, 120_000);

  it("upload lỗi giữa mẻ: chỉ bài upload xong được ghi pending, bài sau vẫn được thử", async () => {
    mocks.kernelOutput.mockImplementation(async () => ({
      log: "",
      files: jobs.items.slice(0, 3).map(({ key }) => ({ fileName: `music-${key}.wav`, url: `https://kaggle.test/music-${key}.wav` })),
    }));
    mocks.command.mockImplementation(async (_file: string, args: string[]) => {
      if (args.includes("upload") && args.some((arg) => arg.includes(jobs.items[1].key))) throw new Error("gh upload lỗi");
      return "";
    });
    await warmMusicLibrary();
    expect(recorded().map(({ id }) => id).sort()).toEqual([jobs.items[0].key, jobs.items[2].key].sort());
  }, 120_000);

  it("MINOR 2: hạn chờ phía TS = giới hạn hàng chờ Kaggle + hạn cứng của kernel, không thôi chờ trước khi kernel xong", async () => {
    const before = Date.now();
    await warmMusicLibrary().catch(() => undefined);
    const { deadline } = mocks.waitKernel.mock.calls[0][2] as { deadline: number };
    const kernelHardLimitMs = 40 * 60_000;
    expect(deadline - before).toBeGreaterThanOrEqual(queueTimeoutMinutes() * 60_000 + kernelHardLimitMs);
    expect(mocks.pushKernel).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ timeoutMinutes: 40 }));
  }, 120_000);

  describe("hạn chờ theo đồng hồ giả (strike 2 RCA-7)", () => {
    const MINUTE = 60_000;
    const POLL_SECONDS_MS = 20_000;
    let clock: number;

    /** Đồng hồ giả: tạo dataset mất 5 phút, đẩy kernel mất 2 phút; kernel xếp hàng `queue` rồi chạy `run`, xong thì TS thấy sau một chu kỳ poll. */
    function fakeKaggle({ queueMinutes, runMinutes }: { queueMinutes: number; runMinutes: number }): void {
      clock = 1_800_000_000_000;
      vi.spyOn(Date, "now").mockImplementation(() => clock);
      const createDefault = mocks.createDataset.getMockImplementation()!;
      mocks.createDataset.mockImplementation(async (...args: unknown[]) => {
        await createDefault(...args);
        clock += 5 * MINUTE;
      });
      mocks.pushKernel.mockImplementation(async () => {
        clock += 2 * MINUTE;
        return "https://kaggle.test/kernel";
      });
      mocks.waitKernel.mockImplementation(async (_auth: unknown, _slug: string, { deadline }: { deadline: number }) => {
        const seenDoneAt = clock + (queueMinutes + runMinutes) * MINUTE + POLL_SECONDS_MS;
        if (seenDoneAt <= deadline) {
          clock = seenDoneAt;
          return { phase: "done", message: "" };
        }
        clock = deadline;
        return { phase: "timeout", message: "" };
      });
    }

    it("sau dataset 5 phút + đẩy 2 phút, xếp hàng 14,9 phút, chạy 40 phút vẫn thấy kernel xong (không timeout oan)", async () => {
      fakeKaggle({ queueMinutes: 14.9, runMinutes: 40 });
      mocks.kernelOutput.mockImplementation(async () => ({
        log: "",
        files: jobs.items.slice(0, 1).map(({ key }) => ({ fileName: `music-${key}.wav`, url: `https://kaggle.test/music-${key}.wav` })),
      }));
      await warmMusicLibrary();
      await expect(mocks.waitKernel.mock.results[0].value).resolves.toMatchObject({ phase: "done" });
      expect(mocks.deleteTimedOutKernel).not.toHaveBeenCalled();
      expect(recorded()).toHaveLength(1);
    }, 120_000);

    it("kernel quá hạn thật thì xoá kernel (không để ăn GPU tiếp) rồi vẫn lấy phần output đã có", async () => {
      fakeKaggle({ queueMinutes: 14.9, runMinutes: 90 });
      mocks.kernelOutput.mockImplementation(async () => ({
        log: "",
        files: jobs.items.slice(0, 1).map(({ key }) => ({ fileName: `music-${key}.wav`, url: `https://kaggle.test/music-${key}.wav` })),
      }));
      await warmMusicLibrary();
      expect(mocks.deleteTimedOutKernel).toHaveBeenCalledTimes(1);
      expect(mocks.deleteTimedOutKernel).toHaveBeenCalledWith(expect.anything(), expect.stringMatching(/^mts-music-run-/));
      expect(recorded()).toHaveLength(1);
    }, 120_000);
  });

  it("Kaggle output missing → CPU publishes with actual engine and distinct asset", async () => {
    mocks.kernelOutput.mockResolvedValue({ log: "", files: [] });
    mocks.runMusicOnCpu.mockImplementation(async ({ dir, jobs: cpuJobs }) => {
      const { writeFile } = await import("node:fs/promises");
      const file = path.join(dir, `music-${cpuJobs[0].key}.wav`);
      await writeFile(file, wavBytes);
      return new Map([[cpuJobs[0].key, file]]);
    });
    await warmMusicLibrary();
    expect(recorded()).toEqual([expect.objectContaining({ engine: "cpu", asset: expect.stringContaining("ai-music-cpu-") })]);
    expect(mocks.recordMusicGeneration).toHaveBeenCalledWith(expect.objectContaining({ engines: ["cpu"], libraryFallback: true }));
  }, 120_000);

  it("ghi giờ GPU lỗi (DB) không làm mất bài kernel đã sinh", async () => {
    mocks.recordGpuUsage.mockRejectedValue(new Error("Thiếu DATABASE_URL"));
    mocks.kernelOutput.mockImplementation(async () => ({
      log: "",
      files: jobs.items.slice(0, 1).map(({ key }) => ({ fileName: `music-${key}.wav`, url: `https://kaggle.test/music-${key}.wav` })),
    }));
    await warmMusicLibrary();
    expect(recorded()).toHaveLength(1);
  }, 120_000);

  it("quá hạn và không lấy được output thì không ghi gì, không ném", async () => {
    mocks.waitKernel.mockResolvedValue({ phase: "timeout", message: "" });
    mocks.kernelOutput.mockRejectedValue(new Error("Kaggle 404"));
    await expect(warmMusicLibrary()).resolves.toBeUndefined();
    expect(mocks.addPendingTracks).not.toHaveBeenCalled();
  });
});
