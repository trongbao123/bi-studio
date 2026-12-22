import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const onConflictDoUpdate = vi.fn<(config: unknown) => Promise<void>>(async () => undefined);
  const values = vi.fn<(row: unknown) => { onConflictDoUpdate: typeof onConflictDoUpdate }>(() => ({ onConflictDoUpdate }));
  const insert = vi.fn<(table: unknown) => { values: typeof values }>(() => ({ values }));
  return { onConflictDoUpdate, values, insert, db: () => ({ insert }) };
});
vi.mock("@/db", () => ({ db: mocks.db }));

import { aiCallLog } from "@/db/schema";
import { AiCallOutcome, AiErrorCause, buildCallLogRow } from "./call-log";
import {
  buildUsageDelta, drainPendingUsage, USAGE_DRAIN_TIMEOUT_MS, estimateCostUsd, exitWhenUsageSettled, jobUsageSummary, mergeDeltas, recordJobUsage, recordLocalJob, vnDay,
  type JobUsageRow, type PriceTable,
} from "./job-usage";

const PRICES: PriceTable = { "model-a": { inPerMTok: 2, outPerMTok: 10 } };
const baseCall = { job: "writer", provider: "claude-cli", model: "opus", ok: true, limited: false, durationMs: 1200 } as const;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("DATABASE_URL", "postgres://test");
});

describe("vnDay", () => {
  it("ngày theo giờ Việt Nam: 17:30 UTC đã sang ngày hôm sau", () => {
    expect(vnDay(new Date("2026-12-13T17:30:00Z"))).toBe("2026-12-14");
    expect(vnDay(new Date("2026-12-13T16:30:00Z"))).toBe("2026-12-13");
  });
});

describe("buildUsageDelta", () => {
  it("token không có thì giữ null, không về 0", () => {
    const delta = buildUsageDelta({ ...baseCall, usage: null });
    expect(delta).toMatchObject({ job: "writer", calls: 1, failures: 0, quotaHits: 0, tokensIn: null, tokensOut: null, costMicros: null, durationMs: 1200, gpuSeconds: 0 });
  });

  it("claude trả total_cost_usd thì đổi sang micro-USD nguyên", () => {
    const delta = buildUsageDelta({ ...baseCall, usage: { tokensIn: 100, tokensOut: 50, costUsd: 0.012345678 } });
    expect(delta).toMatchObject({ tokensIn: 100, tokensOut: 50, costMicros: 12346 });
  });

  it("lỗi thường tính failures, hết quota tính quotaHits (không tính failures)", () => {
    expect(buildUsageDelta({ ...baseCall, ok: false })).toMatchObject({ calls: 1, failures: 1, quotaHits: 0 });
    expect(buildUsageDelta({ ...baseCall, ok: false, limited: true })).toMatchObject({ calls: 1, failures: 0, quotaHits: 1 });
  });

  it("không có costUsd thì ước theo bảng giá khi đủ token và model có giá", () => {
    const delta = buildUsageDelta({ ...baseCall, model: "model-a", usage: { tokensIn: 1_000_000, tokensOut: 500_000, costUsd: null } }, PRICES);
    expect(delta.costMicros).toBe(7_000_000);
  });
});

describe("estimateCostUsd", () => {
  it("thiếu token hoặc model không có giá thì null", () => {
    expect(estimateCostUsd({ model: "model-a", tokensIn: null, tokensOut: 10 }, PRICES)).toBeNull();
    expect(estimateCostUsd({ model: "model-a", tokensIn: 10, tokensOut: null }, PRICES)).toBeNull();
    expect(estimateCostUsd({ model: "lạ", tokensIn: 10, tokensOut: 10 }, PRICES)).toBeNull();
  });

  it("có giá thì tính USD theo triệu token", () => {
    expect(estimateCostUsd({ model: "model-a", tokensIn: 500_000, tokensOut: 100_000 }, PRICES)).toBeCloseTo(2, 6);
  });
});

describe("mergeDeltas", () => {
  it("cộng dồn số đếm; token null + null giữ null, null + số lấy số đã biết", () => {
    const a = buildUsageDelta({ ...baseCall, usage: null });
    const b = buildUsageDelta({ ...baseCall, durationMs: 800, usage: { tokensIn: 10, tokensOut: 5, costUsd: null } });
    const merged = mergeDeltas(a, b);
    expect(merged).toMatchObject({ calls: 2, durationMs: 2000, tokensIn: 10, tokensOut: 5, costMicros: null });
    expect(mergeDeltas(a, a)).toMatchObject({ tokensIn: null, tokensOut: null, costMicros: null });
  });
});

describe("jobUsageSummary", () => {
  const row = (over: Partial<JobUsageRow>): JobUsageRow => ({
    day: "2026-12-13", job: "writer", provider: "claude-cli", model: "opus", calls: 2, failures: 0, quotaHits: 0,
    tokensIn: null, tokensOut: null, costMicros: null, durationMs: 4000, gpuSeconds: 0, ...over,
  });
  const now = new Date("2026-12-13T05:00:00Z");

  it("nhóm theo job, tính trung bình thời gian mỗi lượt, token null giữ null", () => {
    const summary = jobUsageSummary([row({}), row({ provider: "codex-cli", model: "", calls: 1, durationMs: 2000 }), row({ job: "seo", calls: 4, durationMs: 400 })], 7, now);
    const writer = summary.find((item) => item.job === "writer")!;
    expect(writer).toMatchObject({ calls: 3, durationMs: 6000, avgDurationMs: 2000, tokensIn: null, costMicros: null });
    expect(writer.routes).toHaveLength(2);
    expect(summary.find((item) => item.job === "seo")).toMatchObject({ calls: 4, avgDurationMs: 100 });
  });

  it("chỉ lấy các ngày trong cửa sổ `days` tính từ hôm nay theo giờ VN", () => {
    const summary = jobUsageSummary([row({ day: "2026-12-13" }), row({ day: "2026-12-07" }), row({ day: "2026-12-06" })], 7, now);
    expect(summary).toHaveLength(1);
    expect(summary[0].calls).toBe(4);
  });

  it("tổng token/chi phí chỉ cộng các dòng đã có số", () => {
    const summary = jobUsageSummary([row({ tokensIn: 10, tokensOut: 2, costMicros: 300 }), row({ provider: "codex-cli", model: "" })], 7, now);
    expect(summary[0]).toMatchObject({ tokensIn: 10, tokensOut: 2, costMicros: 300 });
  });
});

describe("recordJobUsage / drainPendingUsage", () => {
  it("fire-and-forget: trả về ngay, drain chờ ghi xong; upsert cộng dồn theo (day, job, provider, model)", async () => {
    let release: () => void = () => {};
    mocks.onConflictDoUpdate.mockImplementationOnce(() => new Promise<void>((resolve) => { release = resolve; }));
    recordJobUsage(buildUsageDelta({ ...baseCall, usage: null }));
    let drained = false;
    const draining = drainPendingUsage().then(() => { drained = true; });
    await Promise.resolve();
    expect(drained).toBe(false);
    release();
    await draining;
    expect(drained).toBe(true);
    expect(mocks.insert).toHaveBeenCalledTimes(1);
    const config = mocks.onConflictDoUpdate.mock.calls[0][0] as { target: unknown[] };
    expect(config.target).toHaveLength(4);
  });

  it("lỗi DB không ném ra ngoài, chỉ cảnh báo", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mocks.onConflictDoUpdate.mockRejectedValueOnce(new Error("db chết"));
    recordJobUsage(buildUsageDelta({ ...baseCall, usage: null }));
    await expect(drainPendingUsage()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("không có DATABASE_URL thì không ghi", async () => {
    vi.stubEnv("DATABASE_URL", "");
    recordJobUsage(buildUsageDelta({ ...baseCall, usage: null }));
    await drainPendingUsage();
    expect(mocks.insert).not.toHaveBeenCalled();
  });
});

describe("exitWhenUsageSettled", () => {
  it("DB treo thì thoát sau trần chờ, không treo tiến trình", async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const exit = vi.spyOn(process, "exit").mockImplementation((() => {}) as never);
    let release: () => void = () => {};
    mocks.onConflictDoUpdate.mockImplementationOnce(() => new Promise<void>((resolve) => { release = resolve; }));
    recordJobUsage(buildUsageDelta({ ...baseCall, usage: null }));
    const exiting = exitWhenUsageSettled(2);
    await vi.advanceTimersByTimeAsync(USAGE_DRAIN_TIMEOUT_MS + 1);
    await exiting;
    expect(exit).toHaveBeenCalledWith(2);
    release();
    await drainPendingUsage();
    exit.mockRestore();
    warn.mockRestore();
    vi.useRealTimers();
  });

  it("chờ ghi thống kê xong rồi mới thoát với đúng mã", async () => {
    const order: string[] = [];
    const exit = vi.spyOn(process, "exit").mockImplementation((() => { order.push("exit"); }) as never);
    let release: () => void = () => {};
    mocks.onConflictDoUpdate.mockImplementationOnce(() => new Promise<void>((resolve) => { release = () => { order.push("ghi xong"); resolve(); }; }));
    recordJobUsage(buildUsageDelta({ ...baseCall, usage: null }));
    const exiting = exitWhenUsageSettled(3);
    await Promise.resolve();
    expect(exit).not.toHaveBeenCalled();
    release();
    await exiting;
    expect(order).toEqual(["ghi xong", "exit"]);
    expect(exit).toHaveBeenCalledWith(3);
    exit.mockRestore();
  });
});

describe("recordJobUsage ghi nhật ký từng lượt (AC-2)", () => {
  const failedCall = { ...baseCall, ok: false, limited: false, error: new Error("Extension không phản hồi ở chatgpt.com") } as const;

  it("có dòng nhật ký thì ghi thêm vào ai_call_log cùng lúc với ai_job_usage", async () => {
    const row = buildCallLogRow(failedCall);
    recordJobUsage(buildUsageDelta(failedCall), row);
    await drainPendingUsage();
    expect(mocks.insert).toHaveBeenCalledTimes(2);
    expect(mocks.insert).toHaveBeenCalledWith(aiCallLog);
    expect(mocks.values).toHaveBeenCalledWith(expect.objectContaining({ outcome: AiCallOutcome.Failed, cause: AiErrorCause.Connection, job: "writer", durationMs: 1200 }));
  });

  it("không có dòng nhật ký thì chỉ ghi ai_job_usage như cũ", async () => {
    recordJobUsage(buildUsageDelta({ ...baseCall, usage: null }));
    await drainPendingUsage();
    expect(mocks.insert).toHaveBeenCalledTimes(1);
  });

  it("ghi nhật ký lỗi chỉ cảnh báo, không ném và không chặn ghi thống kê", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mocks.values.mockImplementationOnce(() => ({ onConflictDoUpdate: mocks.onConflictDoUpdate })).mockImplementationOnce((() => Promise.reject(new Error("db chết"))) as never);
    recordJobUsage(buildUsageDelta(failedCall), buildCallLogRow(failedCall));
    await expect(drainPendingUsage()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("việc local ghi nhật ký provider local, lỗi kèm thông điệp rồi ném lại (AC-2)", async () => {
    await recordLocalJob({ job: "voice", model: "vieneu" }, async () => "xong");
    await expect(recordLocalJob({ job: "video-qc", model: "qwen" }, async () => { throw new Error("ECONNRESET socket hang up"); })).rejects.toThrow("ECONNRESET");
    await drainPendingUsage();
    const logs = mocks.values.mock.calls.map(([row]) => row as Record<string, unknown>).filter((row) => "outcome" in row);
    expect(logs).toEqual([
      expect.objectContaining({ job: "voice", provider: "local", outcome: AiCallOutcome.Ok }),
      expect.objectContaining({ job: "video-qc", provider: "local", outcome: AiCallOutcome.Failed, cause: AiErrorCause.Connection }),
    ]);
  });
});
