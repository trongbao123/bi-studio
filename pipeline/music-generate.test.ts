import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ffmpeg, ffmpegLog } from "./ffmpeg";
import { masterMusicTrack, musicTrackPasses, warmMusicLibrary } from "./music-generate";

const mocks = vi.hoisted(() => ({
  addPendingTracks: vi.fn(),
  command: vi.fn(),
  createDataset: vi.fn(),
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
vi.mock("./kaggle", async (load) => ({
  ...(await load<typeof import("./kaggle")>()),
  createDataset: mocks.createDataset,
  gpuQuota: mocks.gpuQuota,
  gpuQueueAvailable: mocks.gpuQueueAvailable,
  kernelOutput: mocks.kernelOutput,
  pushKernel: mocks.pushKernel,
  waitKernel: mocks.waitKernel,
}));
vi.mock("@/lib/music-library", async (load) => ({
  ...(await load<typeof import("@/lib/music-library")>()),
  addPendingTracks: mocks.addPendingTracks,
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

  it("kernel lỗi → không ghi bài pending nào", async () => {
    await run();
    expect(mocks.addPendingTracks).not.toHaveBeenCalled();
  });
});
