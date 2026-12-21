import { describe, expect, it } from "vitest";
import { AiCallOutcome, AiErrorCause } from "./call-log";
import { bucketCalls, errorRows, p95, sourceStats, TraceRange, usageTotals, type TraceCall } from "./trace-model";
import type { JobUsageSummary } from "./job-usage";

const NOW = new Date("2026-12-22T15:30:00Z");
const call = (over: Partial<TraceCall> = {}): TraceCall => ({
  at: new Date("2026-12-22T14:10:00Z"), job: "writer", provider: "claude-cli", model: "opus", outcome: AiCallOutcome.Ok, cause: null, errorMessage: null, durationMs: 1000, ...over,
});

describe("p95 (AC-1)", () => {
  it("nearest-rank: 20 giá trị 1..20 thì P95 = 19", () => {
    expect(p95(Array.from({ length: 20 }, (_, i) => (20 - i) * 1000))).toBe(19_000);
  });
  it("một giá trị thì chính nó; rỗng thì null", () => {
    expect(p95([42])).toBe(42);
    expect(p95([])).toBeNull();
  });
});

describe("bucketCalls (AC-5)", () => {
  it("24 giờ: 24 bucket theo giờ VN, lượt 14:10 UTC rơi vào 21h", () => {
    const buckets = bucketCalls([call(), call({ outcome: AiCallOutcome.Failed, durationMs: 3000 })], TraceRange.Day, NOW);
    expect(buckets).toHaveLength(24);
    const hit = buckets.find((bucket) => bucket.label === "21h");
    expect(hit).toMatchObject({ ok: 1, failed: 1, avgMs: 2000 });
    expect(buckets.filter((bucket) => bucket.ok + bucket.failed > 0)).toHaveLength(1);
  });
  it("7 ngày: 7 bucket theo ngày VN, hôm nay ở cuối; lượt ngoài cửa sổ bị bỏ", () => {
    const old = call({ at: new Date("2026-12-10T00:00:00Z") });
    const buckets = bucketCalls([call(), old], TraceRange.Week, NOW);
    expect(buckets).toHaveLength(7);
    expect(buckets[6]).toMatchObject({ label: "22/12", ok: 1 });
    expect(buckets.reduce((sum, bucket) => sum + bucket.ok, 0)).toBe(1);
  });
  it("bucket không có lượt: avgMs null", () => {
    expect(bucketCalls([], TraceRange.Month, NOW)).toHaveLength(30);
    expect(bucketCalls([], TraceRange.Month, NOW)[0].avgMs).toBeNull();
  });
});

describe("sourceStats", () => {
  it("gom theo nguồn: số lượt, tỉ lệ thành công, độ trễ TB, tỉ trọng; nguồn lạ vào API", () => {
    const stats = sourceStats([call(), call({ outcome: AiCallOutcome.Failed, durationMs: 3000 }), call({ provider: "codex-cli", durationMs: 500 }), call({ provider: "openai" })]);
    const claude = stats.find((s) => s.id === "claude");
    expect(claude).toMatchObject({ calls: 2, okRate: 0.5, avgMs: 2000, share: 0.5 });
    expect(stats.find((s) => s.id === "codex")).toMatchObject({ calls: 1, okRate: 1, avgMs: 500 });
    expect(stats.find((s) => s.id === "api")).toMatchObject({ calls: 1 });
    expect(stats.find((s) => s.id === "agy")).toMatchObject({ calls: 0, okRate: null, avgMs: null });
  });
});

describe("errorRows", () => {
  const failed = (minute: number, cause: AiErrorCause) => call({ at: new Date(Date.UTC(2026, 11, 22, 10, minute)), outcome: AiCallOutcome.Failed, cause, errorMessage: `lỗi ${minute}` });
  it("chỉ lấy lượt lỗi, mới nhất trước, đếm theo nguyên nhân, lọc theo nguyên nhân", () => {
    const calls = [call(), failed(1, AiErrorCause.Quota), failed(5, AiErrorCause.Connection), failed(3, AiErrorCause.Quota)];
    const all = errorRows(calls, null);
    expect(all.rows.map((row) => row.errorMessage)).toEqual(["lỗi 5", "lỗi 3", "lỗi 1"]);
    expect(all.counts).toMatchObject({ all: 3, [AiErrorCause.Quota]: 2, [AiErrorCause.Connection]: 1 });
    expect(errorRows(calls, AiErrorCause.Quota).rows).toHaveLength(2);
  });
  it("giới hạn số dòng trả về nhưng đếm đủ", () => {
    const many = Array.from({ length: 80 }, (_, i) => failed(i % 60, AiErrorCause.Other));
    const result = errorRows(many, null);
    expect(result.rows).toHaveLength(50);
    expect(result.counts.all).toBe(80);
  });
});

describe("usageTotals (token/chi phí từ ai_job_usage, không bịa)", () => {
  const row = (over: Partial<JobUsageSummary>): JobUsageSummary => ({ day: "2026-12-22", job: "writer", provider: "claude-cli", model: "opus", calls: 10, failures: 1, quotaHits: 0, tokensIn: 100, tokensOut: 50, costMicros: 20_000, durationMs: 10_000, gpuSeconds: 0, avgDurationMs: 1000, routes: [], ...over });
  it("cộng token và chi phí đã biết; chi phí đổi sang USD", () => {
    expect(usageTotals([row({}), row({ tokensIn: 300, tokensOut: 150, costMicros: 30_000 })])).toEqual({ calls: 20, failures: 2, tokensIn: 400, tokensOut: 200, costUsd: 0.05 });
  });
  it("mọi dòng đều null thì token/chi phí là null; danh sách rỗng thì 0 lượt và null", () => {
    expect(usageTotals([row({ tokensIn: null, tokensOut: null, costMicros: null })])).toMatchObject({ tokensIn: null, tokensOut: null, costUsd: null });
    expect(usageTotals([])).toEqual({ calls: 0, failures: 0, tokensIn: null, tokensOut: null, costUsd: null });
  });
});
