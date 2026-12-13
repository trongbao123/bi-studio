import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const onConflictDoUpdate = vi.fn(() => ({ catch: async () => undefined }));
  const values = vi.fn<(row: unknown) => { onConflictDoUpdate: typeof onConflictDoUpdate }>(() => ({ onConflictDoUpdate }));
  return { values, recordJobUsage: vi.fn(), db: () => ({ insert: () => ({ values }) }) };
});
vi.mock("@/db", () => ({ db: mocks.db }));
vi.mock("@/lib/ai/job-usage", async (original) => ({ ...(await original<typeof import("@/lib/ai/job-usage")>()), recordJobUsage: mocks.recordJobUsage }));

import { recordLocalJob } from "@/lib/ai/job-usage";
import { recordGpuUsage } from "./kaggle";

const source = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("DATABASE_URL", "postgres://test");
});

describe("recordGpuUsage có job (AC-9: GPU theo việc)", () => {
  it("vẫn ghi _kaggle_gpu cho quota và ghi thêm một dòng ai_job_usage theo việc", async () => {
    await recordGpuUsage(600, "2026-12-13", "voice");
    expect(mocks.values).toHaveBeenCalledWith(expect.objectContaining({ model: "_kaggle_gpu", calls: 10 }));
    expect(mocks.recordJobUsage).toHaveBeenCalledTimes(1);
    expect(mocks.recordJobUsage.mock.calls[0][0]).toMatchObject({ job: "voice", provider: "local", model: "kaggle-gpu", gpuSeconds: 600, durationMs: 600_000, calls: 1 });
  });

  it("không truyền job thì chỉ ghi quota như cũ", async () => {
    await recordGpuUsage(600, "2026-12-13");
    expect(mocks.values).toHaveBeenCalledTimes(1);
    expect(mocks.recordJobUsage).not.toHaveBeenCalled();
  });
});

describe("recordLocalJob — việc chạy local (CPU) ghi thời gian, gpuSeconds 0", () => {
  it("thành công: provider local, durationMs đo được, gpuSeconds 0", async () => {
    await expect(recordLocalJob({ job: "voice", model: "vieneu-cpu" }, async () => "xong")).resolves.toBe("xong");
    expect(mocks.recordJobUsage.mock.calls[0][0]).toMatchObject({ job: "voice", provider: "local", model: "vieneu-cpu", failures: 0, gpuSeconds: 0 });
    expect(mocks.recordJobUsage.mock.calls[0][0].durationMs).toBeGreaterThanOrEqual(0);
  });

  it("lỗi: ghi failures 1 rồi ném lại đúng lỗi gốc", async () => {
    const boom = new Error("hỏng");
    await expect(recordLocalJob({ job: "video-qc", model: "qcvlm-cpu" }, async () => { throw boom; })).rejects.toBe(boom);
    expect(mocks.recordJobUsage.mock.calls[0][0]).toMatchObject({ job: "video-qc", failures: 1, gpuSeconds: 0 });
  });
});

describe("nối việc cho từng nơi ghi giờ GPU (khoá tĩnh)", () => {
  it("giọng Kaggle → voice; QC Kaggle → video-qc; render Kaggle và i2v → render", () => {
    expect(source("./tts-kaggle.ts")).toMatch(/recordGpuUsage\(gpuSeconds, undefined, "voice"\)/);
    expect(source("./qc-kaggle.ts")).toMatch(/recordGpuUsage\(gpuSeconds, undefined, "video-qc"\)/);
    expect(source("./render-kaggle.ts")).toMatch(/recordGpuUsage\(gpuSeconds, undefined, "render"\)/);
    expect(source("./kaggle.ts")).toMatch(/recordGpuUsage\(gpuSeconds, undefined, "render"\)/);
  });

  it("giọng local và QC CPU đo thời gian bằng recordLocalJob; render ghi thời gian dựng", () => {
    expect(source("./render.ts")).toMatch(/recordLocalJob\(\{ job: "voice"/);
    expect(source("./history-render.ts")).toMatch(/recordLocalJob\(\{ job: "voice"/);
    expect(source("./qc-cpu.ts")).toMatch(/recordLocalJob\(\{ job: "video-qc"/);
    expect(source("./render.ts")).toMatch(/job: "render"/);
  });
});
