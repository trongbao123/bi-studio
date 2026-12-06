import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const kaggle = vi.hoisted(() => ({
  createDataset: vi.fn(),
  deleteDataset: vi.fn(),
  downloadTo: vi.fn(),
  kernelOutput: vi.fn(),
  pushKernel: vi.fn(),
  recordGpuUsage: vi.fn(),
  waitKernel: vi.fn(),
}));
vi.mock("./kaggle", () => ({
  ...kaggle,
  kaggleAuth: vi.fn(),
  KERNEL_TIMEOUT_MINUTES: 60,
  queueTimeoutNotice: (minutes: number, fallback: string) => `Kaggle chưa cấp GPU sau ${minutes} phút — lùi về ${fallback}`,
}));

import { kaggleAuth } from "./kaggle";
import { nearestCachedSfx, pendingSfxQueue, queueSfxGeneration, runSfxQueue, sfxCacheFile, sfxCacheKey, sfxFor } from "./sfx-library";

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "sfx-library-"));
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  kaggle.createDataset.mockResolvedValue(undefined);
  kaggle.deleteDataset.mockResolvedValue(undefined);
  kaggle.recordGpuUsage.mockResolvedValue(undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  Object.values(kaggle).forEach((m) => m.mockReset());
});

describe("sfxCacheKey", () => {
  it("chuẩn hoá khoảng trắng/hoa-thường — mô tả khác chút vẫn ra cùng khoá", () => {
    expect(sfxCacheKey("Tiếng Trống Trận")).toBe(sfxCacheKey("  tiếng   trống trận  "));
    expect(sfxCacheKey("tiếng trống trận")).not.toBe(sfxCacheKey("tiếng hô xung trận"));
  });
});

describe("sfxFor — cache hit", () => {
  it("đã có file cache đúng mô tả → trả file đó, không xếp hàng, không cần Kaggle", async () => {
    const file = sfxCacheFile(dir, "drum", "trống trận");
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, "RIFF-DATA");

    const got = await sfxFor("drum", "trống trận", dir);

    expect(got).toBe(file);
    expect(await pendingSfxQueue(dir)).toEqual([]);
  });
});

describe("sfxFor — cache miss", () => {
  it("chưa có mô tả này nhưng loại đã có tiếng khác → xếp hàng + trả tiếng cùng loại gần nhất", async () => {
    const existing = sfxCacheFile(dir, "drum", "trống hội");
    await mkdir(path.dirname(existing), { recursive: true });
    await writeFile(existing, "RIFF-DATA");

    const got = await sfxFor("drum", "trống trận dồn dập", dir);

    expect(got).toBe(existing);
    expect(await pendingSfxQueue(dir)).toEqual([{ type: "drum", description: "trống trận dồn dập" }]);
  });

  it("loại chưa có tiếng nào nhưng loại liền kề (SFX_NEAREST_TYPE) có → trả tiếng loại liền kề", async () => {
    const neighbor = sfxCacheFile(dir, "impact", "va chạm mạnh");
    await mkdir(path.dirname(neighbor), { recursive: true });
    await writeFile(neighbor, "RIFF-DATA");

    const got = await sfxFor("drum", "trống trận", dir); // drum → impact (SFX_NEAREST_TYPE)

    expect(got).toBe(neighbor);
  });

  it("kho trống hoàn toàn (chưa có tiếng nào) → trả 1 tiếng câm hợp lệ, không ném lỗi", async () => {
    const got = await sfxFor("rain", "mưa rơi trên mái tranh", dir);

    expect(got).toBe(path.join(dir, "silence.wav"));
    const buf = await readFile(got);
    expect(buf.subarray(0, 4).toString()).toBe("RIFF");
    expect(buf.subarray(8, 12).toString()).toBe("WAVE");
  });

  it("xếp hàng 2 lần cùng mô tả (chuẩn hoá khác chút) → không xếp trùng", async () => {
    await queueSfxGeneration(dir, "horn", "tiếng tù và vang xa");
    await queueSfxGeneration(dir, "horn", "  Tiếng Tù Và Vang Xa  ");

    expect(await pendingSfxQueue(dir)).toHaveLength(1);
  });
});

describe("nearestCachedSfx", () => {
  it("không có gì ở cả loại chính và loại liền kề → null", async () => {
    expect(await nearestCachedSfx(dir, "thunder")).toBeNull();
  });
});

describe("runSfxQueue", () => {
  it("hàng đợi rỗng → không gọi Kaggle, trả queued=0", async () => {
    const result = await runSfxQueue(dir);

    expect(result).toEqual({ generated: 0, queued: 0, reason: null });
    expect(kaggle.pushKernel).not.toHaveBeenCalled();
  });

  it("thiếu KAGGLE_API_TOKEN → giữ hàng đợi, không gọi Kaggle", async () => {
    vi.mocked(kaggleAuth).mockReturnValue(null);
    await queueSfxGeneration(dir, "fire", "lửa cháy rực");

    const result = await runSfxQueue(dir);

    expect(result.generated).toBe(0);
    expect(result.queued).toBe(1);
    expect(result.reason).toMatch(/KAGGLE_API_TOKEN/);
    expect(await pendingSfxQueue(dir)).toHaveLength(1);
  });

  it("kernel sinh đủ mô tả → tải về cache, xoá khỏi hàng đợi", async () => {
    vi.mocked(kaggleAuth).mockReturnValue({ username: "u", token: "t" });
    await queueSfxGeneration(dir, "fire", "lửa cháy rực");
    kaggle.pushKernel.mockResolvedValue("https://www.kaggle.com/code/u/mts-sfx-run-x");
    kaggle.waitKernel.mockResolvedValue({ phase: "done", message: "" });
    const key = sfxCacheKey("lửa cháy rực");
    kaggle.kernelOutput.mockResolvedValue({ files: [{ fileName: `sfx-${key}.wav`, url: "https://example.test/sfx.wav" }], log: "" });
    kaggle.downloadTo.mockImplementation(async (_url: string, file: string) => writeFile(file, "RIFF-DATA"));

    const result = await runSfxQueue(dir);

    expect(result.generated).toBe(1);
    expect(result.queued).toBe(1);
    expect(result.reason).toBeNull();
    expect(await pendingSfxQueue(dir)).toEqual([]);
    expect(await readFile(sfxCacheFile(dir, "fire", "lửa cháy rực"), "utf8")).toBe("RIFF-DATA");
  });

  it("vòng 1 review: hàng chờ GPU quá hạn → giữ hàng đợi, KHÔNG ghi giờ GPU (kernel chưa từng chạy)", async () => {
    vi.mocked(kaggleAuth).mockReturnValue({ username: "u", token: "t" });
    await queueSfxGeneration(dir, "fire", "lửa cháy rực");
    kaggle.pushKernel.mockResolvedValue("https://www.kaggle.com/code/u/mts-sfx-run-x");
    kaggle.waitKernel.mockResolvedValue({ phase: "queue-timeout", message: "", queueMinutes: 15 });

    const result = await runSfxQueue(dir);

    expect(result.generated).toBe(0);
    expect(result.reason).toBe("Kaggle chưa cấp GPU sau 15 phút — lùi về giữ hàng đợi, dùng tiếng gần nhất");
    expect(await pendingSfxQueue(dir)).toHaveLength(1);
    expect(kaggle.recordGpuUsage).not.toHaveBeenCalled();
  });
});
