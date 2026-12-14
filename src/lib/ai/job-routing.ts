/** Chuỗi AI hiệu lực của từng việc: mặc định trong `AI_JOBS` + ghi đè lưu ở DB + chính sách. Backend, web và script cùng gọi. */

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { isAiJobId, jobById, type AiJobId } from "./jobs";
import { accountGeminiRoutes, isMeteredProvider, normalizeRouteList, type Route } from "./routing";

export const JOB_ROUTES_KEY = "ai_job_routes";

/** Chỉ phần chủ kênh ghi đè trên web; việc nào không có khoá thì dùng chuỗi mặc định. */
export type JobOverrides = Partial<Record<AiJobId, Route[]>>;

export type JobChain = {
  job: AiJobId;
  routes: Route[];
  source: "default" | "override";
  warnings: string[];
  localEngine?: string;
};

export type PolicyMode = "filter" | "reject";

/** Chuỗi AI do người dùng lưu vi phạm chính sách của việc; `violations` liệt kê từng route bị loại và lý do. */
export class ChainPolicyError extends Error {
  constructor(readonly violations: string[]) {
    super(violations.join("; "));
    this.name = "ChainPolicyError";
  }
}

const OPUS_PATTERN = /opus/i;
const CACHE_MS = 60_000;

const routeText = ({ provider, model }: Route) => (model ? `${provider} (${model})` : provider);

/** Lý do route vi phạm luật nhà cung cấp (API trả phí, provider ngoài danh sách cho phép), hoặc `null`. */
function findProviderViolation(def: ReturnType<typeof jobById>, route: Route): string | null {
  const label = routeText(route);
  if (isMeteredProvider(route.provider)) return `${label}: tuyến API trả phí không được dùng`;

  const isProviderBlocked = def.allowedProviders !== undefined && !def.allowedProviders.includes(route.provider);
  const allowedList = def.allowedProviders?.join(", ") ?? "";
  const message = `${label}: việc "${def.label}" chỉ chạy được với ${allowedList}`;

  return isProviderBlocked ? message : null;
}

/** Lý do route vi phạm luật model (Claude thiếu model, Opus ở việc phụ — Opus qua mọi CLI kể cả gemini-cli), hoặc `null`. */
function findModelViolation(def: ReturnType<typeof jobById>, route: Route): string | null {
  const label = routeText(route);
  const isClaudeWithoutModel = route.provider === "claude-cli" && !route.model;
  if (isClaudeWithoutModel) return `${label}: Claude phải ghi rõ model (opus/sonnet/haiku)`;

  const isForbiddenOpus = OPUS_PATTERN.test(route.model ?? "") && !def.allowOpus;
  const message = `${label}: Opus chỉ dành cho việc quan trọng, không dùng cho "${def.label}"`;

  return isForbiddenOpus ? message : null;
}

/** Lý do route vi phạm chính sách của việc, hoặc `null` khi hợp lệ. */
function findRouteViolation(job: AiJobId, route: Route): string | null {
  const def = jobById(job);
  const violation = findProviderViolation(def, route) ?? findModelViolation(def, route);

  return violation;
}

/**
 * Áp chính sách lên một chuỗi route. `filter` bỏ route vi phạm và ghi cảnh báo (đường chạy thật không được sập);
 * `reject` ném `ChainPolicyError` (lúc lưu từ web).
 */
export function assertChainAllowed(job: AiJobId, routes: readonly Route[], mode: PolicyMode = "filter"): { routes: Route[]; warnings: string[] } {
  const def = jobById(job);
  const warnings: string[] = [];
  const allowed: Route[] = [];
  for (const route of routes) {
    const violation = def.kind === "local" ? `${routeText(route)}: việc "${def.label}" chạy engine cố định, không có chuỗi AI` : findRouteViolation(job, route);
    if (violation) warnings.push(violation);
    else allowed.push(route);
  }
  if (mode === "reject" && warnings.length) throw new ChainPolicyError(warnings);
  return { routes: allowed, warnings };
}

/** Chuỗi AI hiệu lực của một việc: ghi đè hợp lệ thắng mặc định; ghi đè rỗng hoặc bị chính sách loại sạch thì về mặc định. */
export function resolveJobChain(job: AiJobId, overrides: JobOverrides): JobChain {
  const def = jobById(job);
  if (def.kind === "local") return { job, routes: [], source: "default", warnings: [], localEngine: def.localEngine };
  const fallback: JobChain = { job, routes: [...def.chain], source: "default", warnings: [] };
  const requested = accountGeminiRoutes(overrides[job] ?? []);
  if (!requested.length) return fallback;
  const { routes, warnings } = assertChainAllowed(job, requested);
  if (!routes.length) return { ...fallback, warnings };
  return { job, routes, source: "override", warnings };
}

/** Lọc JSON đã lưu: bỏ việc lạ, route lạ, chuỗi rỗng. Không áp chính sách (resolver và server action làm). */
export function normalizeJobOverrides(raw: unknown): JobOverrides {
  const source = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const overrides: JobOverrides = {};
  for (const [key, value] of Object.entries(source)) {
    if (!isAiJobId(key)) continue;
    const routes = normalizeRouteList(value);
    if (routes.length) overrides[key] = routes;
  }
  return overrides;
}

const CLAUDE_LABEL = (model: string) => model.charAt(0).toUpperCase() + model.slice(1);

function labelCodexModel(model: string): string {
  if (!model) return "Codex";
  if (model.endsWith("astra")) return "Astra";
  return `Codex ${model}`;
}

/** Nhãn ngắn một route cho web: "Opus", "Astra", "Gemini carbon-medium", "Codex". */
export function describeJobRoute({ provider, model }: Route): string {
  if (provider === "claude-cli") return CLAUDE_LABEL(model);
  if (provider === "codex-cli") return labelCodexModel(model);
  if (provider === "gemini-cli") return model ? `Gemini ${model.replace(/^gemini-\d+(\.\d+)?-/, "")}` : "Gemini";
  return model ? `${provider} ${model}` : provider;
}

/** Chuỗi hiệu lực dạng chữ cho web ("Opus → Astra"); việc local hiện engine. Cùng nguồn `resolveJobChain` với backend. */
export function describeJobChain(job: AiJobId, overrides: JobOverrides): string {
  const chain = resolveJobChain(job, overrides);
  if (chain.localEngine) return chain.localEngine;
  return chain.routes.map(describeJobRoute).join(" → ");
}

let overridesCache: { at: number; value: JobOverrides } | null = null;

/** Cập nhật cache ngay sau khi lưu (server action) để lần đọc kế tiếp không trả bản cũ trong 60 giây. */
export function setJobOverridesCache(value: JobOverrides): void {
  overridesCache = { at: Date.now(), value };
}

/** Nạp ghi đè từ DB, nhớ 60 giây. DB lỗi hoặc chưa cấu hình thì `{}` (dùng mặc định). */
export async function loadJobOverrides(fresh = false): Promise<JobOverrides> {
  if (!fresh && overridesCache && Date.now() - overridesCache.at < CACHE_MS) return overridesCache.value;
  let raw: unknown = null;
  if (process.env.DATABASE_URL) {
    const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, JOB_ROUTES_KEY)).catch(() => []);
    raw = row?.value ?? null;
  }
  overridesCache = { at: Date.now(), value: normalizeJobOverrides(raw) };
  return overridesCache.value;
}
