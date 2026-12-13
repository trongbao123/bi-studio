import { describe, expect, it } from "vitest";
import { AI_JOB_IDS, jobById } from "@/lib/ai/jobs";
import { resolveJobChain, type JobOverrides } from "@/lib/ai/job-routing";
import type { JobUsageSummary } from "@/lib/ai/job-usage";
import { buildAiJobsView, formatCostMicros, formatDurationMs, formatGpuSeconds, formatTokens } from "./ai-jobs-model";

const CODEX = { provider: "codex-cli", model: "" } as const;
const GEMINI = { provider: "gemini-cli", model: "gemini-4-carbon-medium" } as const;

const summary = (over: Partial<JobUsageSummary> & { job: string }): JobUsageSummary => ({
  day: "2026-12-13", provider: "", model: "", calls: 4, failures: 1, quotaHits: 0, tokensIn: null, tokensOut: null, costMicros: null,
  durationMs: 8000, gpuSeconds: 0, avgDurationMs: 2000, routes: [], ...over,
});

describe("định dạng số", () => {
  it("token null hiện — (không phải 0)", () => {
    expect(formatTokens(null)).toBe("—");
    expect(formatTokens(0)).toBe("0");
    expect(formatTokens(12345)).toBe("12.345");
  });

  it("chi phí null hiện —; có số thì hiện USD quy đổi", () => {
    expect(formatCostMicros(null)).toBe("—");
    expect(formatCostMicros(12_346)).toBe("US$0,0123");
    expect(formatCostMicros(2_500_000)).toBe("US$2,50");
  });

  it("thời gian và GPU dễ đọc", () => {
    expect(formatDurationMs(0)).toBe("—");
    expect(formatDurationMs(2000)).toBe("2 giây");
    expect(formatDurationMs(125_000)).toBe("2 phút 5 giây");
    expect(formatGpuSeconds(0)).toBe("—");
    expect(formatGpuSeconds(1800)).toBe("30 phút");
  });
});

describe("buildAiJobsView — web == resolver (AC-7)", () => {
  const overrideSets: JobOverrides[] = [
    {},
    { seo: [GEMINI, CODEX] },
    { writer: [CODEX] },
    { "film-editor": [{ provider: "claude-cli", model: "opus" }] },
    { director: [{ provider: "openrouter", model: "x" }, CODEX] },
  ];

  it.each(overrideSets.map((overrides, index) => [index, overrides] as const))("bộ ghi đè %i: chuỗi từng việc đúng resolveJobChain", (_index, overrides) => {
    const view = buildAiJobsView({ overrides, usage: [] });
    const rows = view.groups.flatMap((group) => group.rows);
    expect(rows.map((row) => row.job).sort()).toEqual([...AI_JOB_IDS].sort());
    for (const row of rows) {
      expect(row.routes).toEqual(resolveJobChain(row.job, overrides).routes);
      expect(row.source).toBe(resolveJobChain(row.job, overrides).source);
    }
  });

  it("việc local hiện engine, không có tuyến AI và không sửa được", () => {
    const row = buildAiJobsView({ overrides: {}, usage: [] }).groups.flatMap((group) => group.rows).find((item) => item.job === "voice")!;
    expect(row).toMatchObject({ kind: "local", routes: [], editable: false, engine: jobById("voice").localEngine });
  });

  it("ghi đè vi phạm chính sách vẫn cho web thấy cảnh báo và chuỗi hiệu lực là mặc định", () => {
    const row = buildAiJobsView({ overrides: { director: [{ provider: "openrouter", model: "x" }] }, usage: [] }).groups.flatMap((group) => group.rows).find((item) => item.job === "director")!;
    expect(row.warnings.length).toBeGreaterThan(0);
    expect(row.routes).toEqual(jobById("director").chain);
    expect(row.source).toBe("default");
  });
});

describe("thống kê hiển thị", () => {
  it("việc có số liệu: lượt, lỗi, token null là —, chi phí null là —", () => {
    const view = buildAiJobsView({ overrides: {}, usage: [summary({ job: "seo", calls: 7, failures: 2, quotaHits: 1 })] });
    const seo = view.groups.flatMap((group) => group.rows).find((row) => row.job === "seo")!;
    expect(seo.usage).toMatchObject({ calls: "7", failures: "2", quotaHits: "1", tokens: "— / —", cost: "—", avgDuration: "2 giây" });
    expect(view.totals.calls).toBe(7);
  });

  it("việc chưa có lượt nào: lượt 0, các cột còn lại —", () => {
    const view = buildAiJobsView({ overrides: {}, usage: [] });
    const writer = view.groups.flatMap((group) => group.rows).find((row) => row.job === "writer")!;
    expect(writer.usage).toMatchObject({ calls: "0", tokens: "— / —", cost: "—", avgDuration: "—", gpu: "—" });
    expect(view.totals.calls).toBe(0);
    expect(view.hasUsage).toBe(false);
  });

  it("ghi chú đơn vị: quy đổi API và ngày theo giờ VN", () => {
    const view = buildAiJobsView({ overrides: {}, usage: [] });
    expect(view.notes.join(" ")).toContain("quy đổi API");
    expect(view.notes.join(" ")).toContain("giờ Việt Nam");
  });

  it("nhóm theo AiJobGroup, mỗi việc xuất hiện đúng một lần", () => {
    const view = buildAiJobsView({ overrides: {}, usage: [] });
    expect(view.groups.length).toBeGreaterThan(1);
    expect(new Set(view.groups.flatMap((group) => group.rows.map((row) => row.job))).size).toBe(AI_JOB_IDS.length);
  });
});
