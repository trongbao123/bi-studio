/** Chuyển cấu hình AI cũ (`ai_routing` theo task, `crew_overrides[vai].models`) sang `ai_job_routes` theo việc. Thuần, không đụng DB. */

import { isCrewRoleId, roleById } from "@/lib/crew/roster";
import { assertChainAllowed, describeJobRoute, normalizeJobOverrides, resolveJobChain, type JobOverrides } from "./job-routing";
import { jobById, type AiJobId } from "./jobs";
import { accountGeminiRoutes, isMeteredProvider, normalizeRouteList, type Route } from "./routing";

/** Khoá app_settings giữ chuỗi AI theo 4 task cũ (story/summary/meta/scenes) — chỉ đọc để migrate, không còn nơi nào dùng. */
export const LEGACY_AI_ROUTING_KEY = "ai_routing";

const LEGACY_TASKS = ["story", "summary", "meta", "scenes"] as const;

/** Dữ liệu thô đọc từ DB trước khi migrate. */
export type LegacyRouteSnapshot = { aiRouting: unknown; crewOverrides: unknown; jobRoutes: unknown };

export type MigrationAction = "giữ" | "bỏ" | "đổi";
export type MigrationLine = { item: string; action: MigrationAction; detail: string };

/** Phần của `crew_overrides` còn giữ sau migrate: bật/tắt vai và trần clip (chuỗi AI đã chuyển sang việc). */
export type CrewKeptOverride = { enabled?: boolean; limit?: number };

export type MigrationPlan = {
  /** Nội dung `ai_job_routes` sau migrate (ghi đè đã có ở web mới thắng dữ liệu cũ). */
  overrides: JobOverrides;
  crewOverridesAfter: Record<string, CrewKeptOverride>;
  report: MigrationLine[];
  /** Có gì cần ghi vào DB không (override mới hoặc còn `models` cũ phải gỡ khỏi `crew_overrides`). */
  changed: boolean;
};

/** Việc AI mà chuỗi `models` của vai cũ áp vào: việc văn bản chính của vai; vai không còn hoặc không dùng AI thì `null`. */
export function legacyRoleToJob(role: string): AiJobId | null {
  if (!isCrewRoleId(role)) return null;
  return roleById(role).jobs.find((job) => jobById(job).kind === "text") ?? null;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

const sameRoutes = (a: readonly Route[], b: readonly Route[]) => a.length === b.length && a.every((route, index) => route.provider === b[index].provider && route.model === b[index].model);

const describeRoutes = (routes: readonly Route[]) => routes.map(describeJobRoute).join(" → ") || "(rỗng)";

function legacyRouteLabel(route: Route): string {
  if (isMeteredProvider(route.provider)) return `${describeJobRoute(route)} [API trả phí]`;
  return describeJobRoute(route);
}

function keptOverride(entry: Record<string, unknown>): CrewKeptOverride {
  const kept: CrewKeptOverride = {};
  if (typeof entry.enabled === "boolean") kept.enabled = entry.enabled;
  if (typeof entry.limit === "number" && Number.isSafeInteger(entry.limit) && entry.limit > 0) kept.limit = entry.limit;
  return kept;
}

function withoutModelsKey(entry: Record<string, unknown>): Record<string, unknown> {
  const kept: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(entry)) {
    if (key !== "models") kept[key] = value;
  }

  return kept;
}

/** `crew_overrides` sau khi gỡ riêng khoá `models` của từng vai; mọi khoá khác (bật/tắt, giới hạn…) giữ nguyên, vai hết khoá thì bỏ. */
export function withoutLegacyModels(raw: unknown): Record<string, unknown> {
  const crew = isRecord(raw) ? raw : {};
  const stripped: Record<string, unknown> = {};
  for (const [role, entry] of Object.entries(crew)) {
    if (!isRecord(entry)) {
      stripped[role] = entry;
      continue;
    }

    const rest = withoutModelsKey(entry);
    if (Object.keys(rest).length) stripped[role] = rest;
  }

  return stripped;
}

type RoleMigration = { job: AiJobId | null; override: Route[] | null; line: MigrationLine };

function migrateRoleModels(role: string, models: unknown, existing: JobOverrides): RoleMigration {
  const job = legacyRoleToJob(role);
  if (!job) return { job, override: null, line: { item: role, action: "bỏ", detail: "vai không còn trong sổ nhân sự hoặc không dùng AI văn bản — chuỗi cũ bị bỏ" } };
  if (existing[job]) return { job, override: null, line: { item: role, action: "giữ", detail: `đã có ghi đè ở ai_job_routes cho "${job}" — dùng bản đó, bỏ chuỗi cũ` } };
  const { routes, warnings } = assertChainAllowed(job, accountGeminiRoutes(normalizeRouteList(models)));
  const dropped = warnings.length ? `; bỏ: ${warnings.join("; ")}` : "";
  if (!routes.length) return { job, override: null, line: { item: role, action: "bỏ", detail: `không còn route hợp lệ cho "${job}"${dropped}` } };
  if (sameRoutes(routes, jobById(job).chain)) {
    const detail = warnings.length ? `trùng mặc định mới sau khi lọc${dropped}` : "trùng mặc định mới — chuỗi hiệu lực không đổi";
    return { job, override: null, line: { item: role, action: "giữ", detail } };
  }
  return { job, override: routes, line: { item: role, action: "giữ", detail: `ghi đè khác mặc định cho "${job}": ${describeRoutes(routes)}${dropped}` } };
}

function legacyTaskLines(aiRouting: unknown): MigrationLine[] {
  if (!isRecord(aiRouting)) return [];
  return LEGACY_TASKS.flatMap((task) => {
    const routes = normalizeRouteList(aiRouting[task]);
    if (!routes.length) return [];
    return [{ item: `${LEGACY_AI_ROUTING_KEY}.${task}`, action: "bỏ" as const, detail: `thay bằng bảng chủ kênh theo việc; route cũ: ${routes.map(legacyRouteLabel).join(" → ")}` }];
  });
}

/** Kế hoạch migrate: không ghi gì, chỉ tính ra `ai_job_routes` mới, phần `crew_overrides` còn giữ và báo cáo từng mục. */
export function planJobMigration(snapshot: LegacyRouteSnapshot): MigrationPlan {
  const existing = normalizeJobOverrides(snapshot.jobRoutes);
  const crew = isRecord(snapshot.crewOverrides) ? snapshot.crewOverrides : {};
  const overrides: JobOverrides = {};
  const crewOverridesAfter: Record<string, CrewKeptOverride> = {};
  const report: MigrationLine[] = [];
  let hasLegacyModels = false;
  for (const [role, entry] of Object.entries(crew)) {
    if (!isRecord(entry)) continue;
    const kept = keptOverride(entry);
    if (isCrewRoleId(role) && Object.keys(kept).length) crewOverridesAfter[role] = kept;
    if (!Array.isArray(entry.models)) continue;
    hasLegacyModels = true;
    const migrated = migrateRoleModels(role, entry.models, existing);
    report.push(migrated.line);
    if (migrated.job && migrated.override) overrides[migrated.job] = migrated.override;
  }
  report.push(...legacyTaskLines(snapshot.aiRouting));
  const merged: JobOverrides = { ...overrides, ...existing };
  const changed = hasLegacyModels || JSON.stringify(merged) !== JSON.stringify(existing);
  return { overrides: merged, crewOverridesAfter, report, changed };
}

/** Chuỗi hiệu lực CŨ của một việc: `models` của vai cũ nếu có, ngược lại mặc định (đã giữ nguyên theo bảng chủ kênh, vd writer). */
export function effectiveChainBefore(job: AiJobId, snapshot: LegacyRouteSnapshot): Route[] {
  const crew = isRecord(snapshot.crewOverrides) ? snapshot.crewOverrides : {};
  for (const [role, entry] of Object.entries(crew)) {
    if (legacyRoleToJob(role) !== job || !isRecord(entry)) continue;
    const routes = accountGeminiRoutes(normalizeRouteList(entry.models));
    if (routes.length) return routes;
  }
  return [...jobById(job).chain];
}

/** Chuỗi hiệu lực MỚI của một việc sau migrate: đúng `resolveJobChain` mà router và web dùng. */
export function effectiveChainAfter(job: AiJobId, overrides: JobOverrides): Route[] {
  return resolveJobChain(job, overrides).routes;
}

/** Báo cáo dry-run dạng chữ để in ra terminal. */
export function formatMigrationReport(plan: MigrationPlan): string {
  const lines = plan.report.map((line) => `- ${line.item} — ${line.action} — ${line.detail}`);
  const overrideJobs = Object.keys(plan.overrides);
  const summary = plan.changed
    ? `Sẽ ghi: ai_job_routes (${overrideJobs.length ? overrideJobs.join(", ") : "rỗng"}), gỡ "models" khỏi crew_overrides, sao lưu khoá cũ.`
    : "Không có gì cần ghi — cấu hình đã ở dạng mới.";
  return [...lines, "", summary].join("\n");
}
