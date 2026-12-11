import { describe, expect, it, vi } from "vitest";
import type { QcWindowVerdict } from "@/lib/crew/qc-types";
import { QC_CRITERIA } from "@/lib/crew/qc-types";
import { QcKaggleError, qcEngine, reviewWindowsOnKaggle } from "../qc-kaggle";
import { aiUnavailableKind } from "./qc-infra-failure";
import type { QcVerdictCache } from "./qc-cache-store";
import { cachedBatchReviewer, kaggleBatchReviewer, kaggleCacheKey, configuredBatchReviewer } from "./qc-kaggle-review";

vi.mock("../qc-kaggle", async (importOriginal) => ({ ...(await importOriginal<typeof import("../qc-kaggle")>()), reviewWindowsOnKaggle: vi.fn() }));

const kaggle = vi.mocked(reviewWindowsOnKaggle);
const scores = Object.fromEntries(QC_CRITERIA.map((criterion) => [criterion, 90])) as QcWindowVerdict["scores"];
const verdict: QcWindowVerdict = { scores, issues: [] };
const windows = [{ from: 0, to: 600 }, { from: 600, to: 1200 }];
const input = { windows, file: "f.mp4", context: "c", cues: [] };
const memory = (): QcVerdictCache & { map: Map<string, QcWindowVerdict> } => {
  const map = new Map<string, QcWindowVerdict>();
  return { map, get: async (key) => map.get(key), put: async (key, value) => void map.set(key, value) };
};

describe("qcEngine", () => {
  it("mặc định tắt; chỉ 'kaggle' (không phân biệt hoa thường) bật", () => {
    expect(qcEngine({})).toBe("default");
    expect(qcEngine({ QC_ENGINE: "gemini" })).toBe("default");
    expect(qcEngine({ QC_ENGINE: " Kaggle " })).toBe("kaggle");
  });
});

describe("kaggleBatchReviewer", () => {
  it("kernel trả đủ → verdict theo cửa sổ, không có lỗi", async () => {
    kaggle.mockResolvedValueOnce(new Map(windows.map((window) => [window, verdict])));
    const out = await kaggleBatchReviewer(input);
    expect(out.verdicts).toEqual([verdict, verdict]);
    expect(out.failures).toEqual([]);
  });

  it.each(["queueTimeout", "gpuQuota", "runTimeout", "kernelFailed", "notConfigured"] as const)("Kaggle %s → mọi cửa sổ skipped, lý do hạ tầng → aiUnavailable kaggle (không Gemini)", async (kind) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    kaggle.mockRejectedValueOnce(new QcKaggleError(kind));
    const out = await kaggleBatchReviewer(input);
    expect(out.verdicts).toEqual(["skipped", "skipped"]);
    expect(aiUnavailableKind(out.failures)).toBe("kaggle");
  });

  it("lỗi tạo proxy (ffmpeg) không phải hạ tầng → không được cho qua như Kaggle lỗi", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    kaggle.mockRejectedValueOnce(new Error("Invalid data found"));
    const out = await kaggleBatchReviewer(input);
    expect(aiUnavailableKind(out.failures)).toBeUndefined();
  });

  it("kernel bỏ sót một cửa sổ → chỉ cửa sổ đó skipped", async () => {
    kaggle.mockResolvedValueOnce(new Map([[windows[0], verdict]]));
    const out = await kaggleBatchReviewer(input);
    expect(out.verdicts).toEqual([verdict, "skipped"]);
    expect(out.failures).toHaveLength(1);
    expect(out.failures[0]).toMatchObject({ from: 600, to: 1200 });
  });
});

describe("cachedBatchReviewer", () => {
  const key = (window: { from: number }) => `k${window.from}`;

  it("cửa sổ đã cache không gửi lên Kaggle; kết quả mới được lưu với khoá có tên engine", async () => {
    const store = memory();
    store.map.set(kaggleCacheKey("k0"), verdict);
    const batch = vi.fn(async ({ windows: sent }) => ({ reviewedWindows: sent, verdicts: sent.map(() => verdict), failures: [] }));
    const out = await cachedBatchReviewer(batch, store, key)(input);
    expect(batch).toHaveBeenCalledWith(expect.objectContaining({ windows: [windows[1]] }));
    expect(out.verdicts).toEqual([verdict, verdict]);
    expect(store.map.has(kaggleCacheKey("k600"))).toBe(true);
    expect(kaggleCacheKey("k0")).toContain("kaggle-vlm");
  });

  it("đủ cache → không mở kernel", async () => {
    const store = memory();
    for (const window of windows) store.map.set(kaggleCacheKey(key(window)), verdict);
    const batch = vi.fn();
    await cachedBatchReviewer(batch, store, key)(input);
    expect(batch).not.toHaveBeenCalled();
  });

  it("cửa sổ skipped/lỗi không bị lưu", async () => {
    const store = memory();
    const batch = vi.fn(async ({ windows: sent }) => ({ reviewedWindows: sent, verdicts: sent.map(() => "skipped" as const), failures: sent.map((window: object) => ({ ...window, reason: "x" })) }));
    const out = await cachedBatchReviewer(batch, store, key)(input);
    expect(store.map.size).toBe(0);
    expect(out.failures).toHaveLength(2);
  });
});

describe("configuredBatchReviewer", () => {
  it.each(["kaggle", "cpu"] as const)("ghi engine thực tế khi chọn %s", async (engine) => {
    const gpu = vi.fn().mockResolvedValue({ reviewedWindows: windows, verdicts: windows.map(() => verdict), failures: [], engine: "kaggle" });
    const cpu = vi.fn().mockResolvedValue({ reviewedWindows: windows, verdicts: windows.map(() => verdict), failures: [], engine: "cpu" });
    const out = await configuredBatchReviewer({ engine, kaggle: gpu, cpu })(input);
    expect(out.engine).toBe(engine);
    expect(gpu).toHaveBeenCalledTimes(engine === "kaggle" ? 1 : 0);
    expect(cpu).toHaveBeenCalledTimes(engine === "cpu" ? 1 : 0);
  });

  it.each([true, false])("Kaggle lỗi → CPU (CPU thành công: %s)", async (success) => {
    kaggle.mockRejectedValueOnce(new QcKaggleError("queueTimeout"));
    const cpu = vi.fn().mockResolvedValue({
      engine: "cpu", reviewedWindows: windows, verdicts: windows.map(() => success ? verdict : "skipped"),
      failures: success ? [] : windows.map(window => ({ ...window, reason: "CPU QC không chạy được" })),
    });
    const out = await configuredBatchReviewer({ engine: "kaggle", kaggle: kaggleBatchReviewer, cpu })(input);
    expect(cpu).toHaveBeenCalledOnce();
    expect(out.engine).toBe("cpu");
    expect(aiUnavailableKind(out.failures)).toBe(success ? undefined : "infrastructure");
  });
});
