import { AI_JOB_IDS, jobById, type AiJobGroup, type AiJobId } from "@/lib/ai/jobs";
import { describeJobRoute, resolveJobChain, type JobOverrides } from "@/lib/ai/job-routing";
import type { JobUsageSummary } from "@/lib/ai/job-usage";
import type { Route } from "@/lib/ai/routing";

const DASH = "—";
const MICROS_PER_USD = 1_000_000;
const SMALL_COST_USD = 1;
const SMALL_COST_DECIMALS = 4;
const COST_DECIMALS = 2;
const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;

const GROUP_LABEL: Record<AiJobGroup, string> = {
  content: "Nội dung",
  production: "Sản xuất",
  post: "Hậu kỳ",
  growth: "Tăng trưởng",
  engineering: "Kỹ thuật",
};
const GROUP_ORDER: AiJobGroup[] = ["content", "production", "post", "growth", "engineering"];

const number = new Intl.NumberFormat("vi-VN");

/** Số token; chưa có số (CLI không trả) hiện —, không hiện 0. */
export const formatTokens = (value: number | null): string => (value === null ? DASH : number.format(value));

/** Chi phí quy đổi theo giá API (micro-USD); chưa có số hiện —. */
export function formatCostMicros(micros: number | null): string {
  if (micros === null) return DASH;
  const usd = micros / MICROS_PER_USD;
  return `US$${usd.toLocaleString("vi-VN", { minimumFractionDigits: COST_DECIMALS, maximumFractionDigits: usd < SMALL_COST_USD ? SMALL_COST_DECIMALS : COST_DECIMALS })}`;
}

/** Thời gian dạng "2 phút 5 giây"; 0 hiện —. */
export function formatDurationMs(ms: number): string {
  if (ms <= 0) return DASH;
  const totalSeconds = Math.round(ms / MS_PER_SECOND);
  const minutes = Math.floor(totalSeconds / SECONDS_PER_MINUTE);
  const seconds = totalSeconds % SECONDS_PER_MINUTE;
  if (!minutes) return `${seconds} giây`;
  return seconds ? `${minutes} phút ${seconds} giây` : `${minutes} phút`;
}

/** Giờ GPU Kaggle dạng phút; 0 hiện —. */
export function formatGpuSeconds(seconds: number): string {
  if (seconds <= 0) return DASH;
  return `${Math.round(seconds / SECONDS_PER_MINUTE)} phút`;
}

export type JobUsageText = { calls: string; failures: string; quotaHits: string; tokens: string; cost: string; avgDuration: string; gpu: string };

export type AiJobRow = {
  job: AiJobId;
  label: string;
  kind: "text" | "local";
  routes: Route[];
  chainText: string;
  source: "default" | "override";
  warnings: string[];
  engine?: string;
  editable: boolean;
  allowOpus: boolean;
  usage: JobUsageText;
};

export type AiJobGroupView = { group: AiJobGroup; label: string; rows: AiJobRow[] };

export type AiJobsView = {
  groups: AiJobGroupView[];
  totals: { calls: number; failures: number; quotaHits: number };
  hasUsage: boolean;
  notes: string[];
};

const EMPTY_USAGE: JobUsageText = { calls: "0", failures: "0", quotaHits: "0", tokens: `${DASH} / ${DASH}`, cost: DASH, avgDuration: DASH, gpu: DASH };

function usageText(summary: JobUsageSummary | undefined): JobUsageText {
  if (!summary) return EMPTY_USAGE;
  return {
    calls: number.format(summary.calls),
    failures: number.format(summary.failures),
    quotaHits: number.format(summary.quotaHits),
    tokens: `${formatTokens(summary.tokensIn)} / ${formatTokens(summary.tokensOut)}`,
    cost: formatCostMicros(summary.costMicros),
    avgDuration: formatDurationMs(summary.avgDurationMs),
    gpu: formatGpuSeconds(summary.gpuSeconds),
  };
}

function buildRow(job: AiJobId, overrides: JobOverrides, summary: JobUsageSummary | undefined): AiJobRow {
  const def = jobById(job);
  const chain = resolveJobChain(job, overrides);
  return {
    job,
    label: def.label,
    kind: def.kind,
    routes: chain.routes,
    chainText: chain.localEngine ?? chain.routes.map(describeJobRoute).join(" → "),
    source: chain.source,
    warnings: chain.warnings,
    engine: chain.localEngine,
    editable: def.kind === "text",
    allowOpus: def.allowOpus,
    usage: usageText(summary),
  };
}

const NOTES = [
  "Ngày thống kê tính theo giờ Việt Nam (khác ngày hạn mức Gemini theo giờ Pacific).",
  "Chi phí là số quy đổi API (giá tham khảo) — các gói Claude, ChatGPT, Gemini không tính tiền theo token. Chỉ hiện khi CLI trả đủ token và model có giá; còn lại hiện —.",
  "Token hiện — khi CLI không trả (Gemini qua Antigravity, Codex khi chưa bật --json).",
];

export type AiJobsViewInput = { overrides: JobOverrides; usage: JobUsageSummary[] };

/** Dữ liệu trang `/studio/ai`: chuỗi hiệu lực lấy từ CHÍNH `resolveJobChain` (cùng router backend) cộng số liệu thống kê. */
export function buildAiJobsView({ overrides, usage }: AiJobsViewInput): AiJobsView {
  const byJob = new Map(usage.map((summary) => [summary.job, summary]));
  const groups = GROUP_ORDER.map((group) => ({
    group,
    label: GROUP_LABEL[group],
    rows: AI_JOB_IDS.filter((job) => jobById(job).group === group).map((job) => buildRow(job, overrides, byJob.get(job))),
  })).filter((group) => group.rows.length);
  return {
    groups,
    totals: {
      calls: usage.reduce((sum, item) => sum + item.calls, 0),
      failures: usage.reduce((sum, item) => sum + item.failures, 0),
      quotaHits: usage.reduce((sum, item) => sum + item.quotaHits, 0),
    },
    hasUsage: usage.length > 0,
    notes: NOTES,
  };
}
