import { describe, expect, it } from "vitest";
import { AiCallOutcome, AiErrorCause } from "./call-log";
import { AiSourceId, TraceRange, type TraceCall } from "./trace-model";
import { buildTraceView, percentChange, splitWindow, type TraceViewInput } from "./trace-view";

const NOW = new Date("2026-12-22T15:30:00Z");
const HOUR = 3_600_000;
const call = (hoursAgo: number, over: Partial<TraceCall> = {}): TraceCall => ({
  at: new Date(NOW.getTime() - hoursAgo * HOUR), job: "writer", provider: "claude-cli", model: "opus", outcome: AiCallOutcome.Ok, cause: null, errorMessage: null, durationMs: 1000, ...over,
});
const input = (calls: TraceCall[], params: Partial<TraceViewInput["params"]> = {}): TraceViewInput => ({
  calls, usage: [], quotas: [], now: NOW, params: { range: TraceRange.Day, role: null, source: null, cause: null, ...params },
});

describe("percentChange (AC-1)", () => {
  it("tính % đổi so với kỳ trước; kỳ trước 0 hoặc thiếu thì null (không bịa)", () => {
    expect(percentChange(110, 100)).toBeCloseTo(0.1);
    expect(percentChange(50, 100)).toBeCloseTo(-0.5);
    expect(percentChange(5, 0)).toBeNull();
    expect(percentChange(5, null)).toBeNull();
    expect(percentChange(null, 5)).toBeNull();
  });
});

describe("splitWindow (AC-5)", () => {
  it("tách kỳ này (24 giờ gần nhất) và kỳ trước (24 giờ liền trước)", () => {
    const { current, previous } = splitWindow([call(1), call(23), call(25), call(47), call(49)], TraceRange.Day, NOW);
    expect(current).toHaveLength(2);
    expect(previous).toHaveLength(2);
  });
});

describe("buildTraceView", () => {
  it("tổng, bucket giờ, nguồn, và so với kỳ trước", () => {
    const view = buildTraceView(input([call(1), call(2, { outcome: AiCallOutcome.Failed, cause: AiErrorCause.Connection, errorMessage: "x", durationMs: 3000 }), call(30)]));
    expect(view.totals).toMatchObject({ calls: 2, failed: 1, avgMs: 2000 });
    expect(view.previousTotals).toMatchObject({ calls: 1 });
    expect(view.buckets).toHaveLength(24);
    expect(view.sources.find((source) => source.id === AiSourceId.Claude)?.calls).toBe(2);
  });

  it("kỳ trước không có lượt nào thì previousTotals null", () => {
    expect(buildTraceView(input([call(1)])).previousTotals).toBeNull();
  });

  it("lọc theo vai: chỉ lượt của việc thuộc vai đó; tuỳ chọn vai kèm số lượt", () => {
    const view = buildTraceView(input([call(1), call(1, { job: "seo", provider: "codex-cli" })], { role: "seo" }));
    expect(view.totals.calls).toBe(1);
    expect(view.roleOptions.find((option) => option.value === "seo")).toMatchObject({ label: "SEO", calls: 1 });
    expect(view.roleOptions[0]).toMatchObject({ value: "all", calls: 2 });
  });

  it("lọc theo nguồn; lượt gọi theo vai sắp giảm dần", () => {
    const calls = [call(1), call(1), call(1, { job: "seo", provider: "codex-cli" })];
    const view = buildTraceView(input(calls, { source: AiSourceId.Codex }));
    expect(view.totals.calls).toBe(1);
    expect(buildTraceView(input(calls)).roleCalls.map((row) => [row.title, row.calls])).toEqual([["Biên kịch", 2], ["SEO", 1]]);
  });

  it("bảng lỗi: tên vai, nguồn, đếm theo nguyên nhân và lọc theo nguyên nhân", () => {
    const failed = (cause: AiErrorCause) => call(1, { outcome: AiCallOutcome.Failed, cause, errorMessage: "lỗi", job: "image-prompts-unknown" });
    const view = buildTraceView(input([failed(AiErrorCause.Quota), call(2, { job: "scene-prompts", provider: "web", outcome: AiCallOutcome.Failed, cause: AiErrorCause.Connection, errorMessage: "mất" })], { cause: AiErrorCause.Connection }));
    expect(view.errors.counts).toMatchObject({ all: 2, [AiErrorCause.Quota]: 1, [AiErrorCause.Connection]: 1 });
    expect(view.errors.rows).toHaveLength(1);
    expect(view.errors.rows[0]).toMatchObject({ roleTitle: "Họa sĩ vẽ ảnh (web)", source: AiSourceId.ChatGptWeb, message: "mất" });
  });

  it("việc không thuộc vai nào hiện tên việc thô, không ném lỗi", () => {
    const view = buildTraceView(input([call(1, { job: "khong-co-vai", outcome: AiCallOutcome.Failed, cause: AiErrorCause.Other, errorMessage: "a" })]));
    expect(view.errors.rows[0].roleTitle).toBe("khong-co-vai");
  });
});

describe("review vòng 1: số không bịa", () => {
  const monthInput = (calls: TraceCall[]) => input(calls, { range: TraceRange.Month });
  it("30 ngày: kỳ trước vượt hạn giữ log nên không so (previousTotals null)", () => {
    expect(buildTraceView(monthInput([call(1), call(24 * 31)])).previousTotals).toBeNull();
  });
  it("24 giờ: log mới bắt đầu ghi sau đầu kỳ trước thì không so", () => {
    expect(buildTraceView(input([call(1), call(30)])).previousTotals).not.toBeNull();
    expect(buildTraceView({ ...input([call(1), call(30)]), logStartedAt: new Date(NOW.getTime() - 20 * HOUR) }).previousTotals).toBeNull();
  });
  it("đọc log lỗi: logOk=false được truyền ra để UI hiện — thay vì 0", () => {
    expect(buildTraceView({ ...input([]), logOk: false }).logOk).toBe(false);
    expect(buildTraceView(input([])).logOk).toBe(true);
  });
  it("token/chi phí theo bộ lọc vai và nguồn; 24 giờ không có số theo giờ nên null", () => {
    const usage = [
      { day: "2026-12-22", job: "writer", provider: "claude-cli", model: "opus", calls: 4, failures: 0, quotaHits: 0, tokensIn: 100, tokensOut: 10, costMicros: 5_000, durationMs: 4000, gpuSeconds: 0, avgDurationMs: 1000, routes: [{ day: "2026-12-22", job: "writer", provider: "claude-cli", model: "opus", calls: 4, failures: 0, quotaHits: 0, tokensIn: 100, tokensOut: 10, costMicros: 5_000, durationMs: 4000, gpuSeconds: 0 }] },
      { day: "2026-12-22", job: "seo", provider: "codex-cli", model: "", calls: 2, failures: 0, quotaHits: 0, tokensIn: 50, tokensOut: 5, costMicros: null, durationMs: 2000, gpuSeconds: 0, avgDurationMs: 1000, routes: [{ day: "2026-12-22", job: "seo", provider: "codex-cli", model: "", calls: 2, failures: 0, quotaHits: 0, tokensIn: 50, tokensOut: 5, costMicros: null, durationMs: 2000, gpuSeconds: 0 }] },
    ];
    const week = { ...input([call(1)], { range: TraceRange.Week }), usage };
    expect(buildTraceView(week).usage).toMatchObject({ tokensIn: 150 });
    expect(buildTraceView({ ...week, params: { ...week.params, role: "seo" } }).usage).toMatchObject({ tokensIn: 50, costUsd: null });
    expect(buildTraceView({ ...week, params: { ...week.params, source: AiSourceId.Claude } }).usage).toMatchObject({ tokensIn: 100, costUsd: 0.005 });
    expect(buildTraceView({ ...week, params: { ...week.params, range: TraceRange.Day } }).usage).toBeNull();
  });
  it("Gemini web và ChatGPT web chưa ghi nhật ký: logged=false", () => {
    const sources = buildTraceView(input([call(1)])).sources;
    expect(sources.find((s) => s.id === AiSourceId.GeminiWeb)?.logged).toBe(false);
    expect(sources.find((s) => s.id === AiSourceId.ChatGptWeb)?.logged).toBe(false);
    expect(sources.find((s) => s.id === AiSourceId.Claude)?.logged).toBe(true);
  });
});
