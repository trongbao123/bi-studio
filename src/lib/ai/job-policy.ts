/** Chính sách route theo việc — thuần (không DB), dùng được cả ở web client lẫn backend. */

import { jobById, type AiJobId } from "./jobs";
import { isMeteredProvider, type Route } from "./routing";

const OPUS_PATTERN = /opus/i;

/** Nhãn route cho thông báo vi phạm: "provider (model)". */
export const routeText = ({ provider, model }: Route) => (model ? `${provider} (${model})` : provider);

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
export function findRouteViolation(job: AiJobId, route: Route): string | null {
  const def = jobById(job);
  const violation = findProviderViolation(def, route) ?? findModelViolation(def, route);

  return violation;
}

/** Route có được dùng cho việc không (cùng luật `assertChainAllowed`); dùng để lọc lựa chọn trên giao diện. */
export function isRouteAllowedForJob(job: AiJobId, route: Route): boolean {
  const isLocalJob = jobById(job).kind === "local";
  if (isLocalJob) return false;

  return findRouteViolation(job, route) === null;
}
