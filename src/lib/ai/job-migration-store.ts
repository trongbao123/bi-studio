import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { CREW_OVERRIDES_KEY } from "@/lib/crew/overrides";
import { JOB_ROUTES_KEY } from "./job-routing";
import { LEGACY_AI_ROUTING_KEY, withoutLegacyModels, type LegacyRouteSnapshot, type MigrationPlan } from "./job-migration";

/** Bản sao lưu `ai_routing` / `crew_overrides` trước khi `--apply` sửa; không bao giờ bị ghi đè bởi lần chạy sau. */
export const LEGACY_ROUTING_BACKUP_KEY = "ai_routing_legacy";
export const LEGACY_CREW_BACKUP_KEY = "crew_overrides_legacy";

const READ_KEYS = [LEGACY_AI_ROUTING_KEY, CREW_OVERRIDES_KEY, JOB_ROUTES_KEY, LEGACY_ROUTING_BACKUP_KEY, LEGACY_CREW_BACKUP_KEY];

type StoredSettings = Map<string, unknown>;

async function readSettings(): Promise<StoredSettings> {
  const rows = await db().select({ key: appSettings.key, value: appSettings.value }).from(appSettings).where(inArray(appSettings.key, READ_KEYS));
  return new Map(rows.map((row) => [row.key, row.value]));
}

/** Chỉ đọc: lấy ba khoá cần migrate (không ghi gì). Thiếu khoá thì `null`. */
export async function loadLegacySnapshot(): Promise<LegacyRouteSnapshot> {
  const settings = await readSettings();
  return {
    aiRouting: settings.get(LEGACY_AI_ROUTING_KEY) ?? null,
    crewOverrides: settings.get(CREW_OVERRIDES_KEY) ?? null,
    jobRoutes: settings.get(JOB_ROUTES_KEY) ?? null,
  };
}

async function writeSetting(key: string, value: unknown): Promise<void> {
  await db().insert(appSettings).values({ key, value: value as object }).onConflictDoUpdate({ target: appSettings.key, set: { value: value as object, updatedAt: new Date() } });
}

/**
 * GHI DB (chỉ chạy tay với `--apply`): sao lưu `ai_routing` và `crew_overrides` (bản đầu tiên giữ mãi), ghi `ai_job_routes`,
 * gỡ riêng khoá `models` khỏi `crew_overrides` (giữ mọi khoá khác). KHÔNG xoá `ai_routing`. Plan không đổi gì thì không ghi. Lần chạy lặp cho cùng kết quả.
 */
export async function applyMigrationPlan(plan: MigrationPlan, snapshot: LegacyRouteSnapshot): Promise<void> {
  if (!plan.changed) return;
  const settings = await readSettings();
  if (!settings.has(LEGACY_ROUTING_BACKUP_KEY) && snapshot.aiRouting !== null) await writeSetting(LEGACY_ROUTING_BACKUP_KEY, snapshot.aiRouting);
  if (!settings.has(LEGACY_CREW_BACKUP_KEY) && snapshot.crewOverrides !== null) await writeSetting(LEGACY_CREW_BACKUP_KEY, snapshot.crewOverrides);
  await writeSetting(JOB_ROUTES_KEY, plan.overrides);
  await stripLegacyModelsInPlace();
}

/** Gỡ `models` khỏi `crew_overrides` bằng đọc-sửa-ghi trong một transaction khoá dòng: bật/tắt vai lưu từ web xen giữa không bị ghi đè. */
async function stripLegacyModelsInPlace(): Promise<void> {
  await db().transaction(async (tx) => {
    const [row] = await tx.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, CREW_OVERRIDES_KEY)).for("update");
    if (!row) return;

    await tx.update(appSettings).set({ value: withoutLegacyModels(row.value), updatedAt: new Date() }).where(eq(appSettings.key, CREW_OVERRIDES_KEY));
  });
}

