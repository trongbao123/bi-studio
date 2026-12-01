/** Ghi đè chuỗi AI / bật-tắt vai trên trang Quy trình, lưu trong `app_settings["crew_overrides"]`. */

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import type { ProviderId, Route } from "@/lib/ai/routing";
import { CREW_ROLE_IDS, roleById, type CrewRoleId } from "./roster";

/** Ghi đè theo vai: `models` thắng chuỗi AI mặc định khi không rỗng, `enabled` thắng mặc định bật/tắt của vai. */
export type CrewOverrides = Partial<Record<CrewRoleId, { models?: Route[]; enabled?: boolean }>>;

export const CREW_OVERRIDES_KEY = "crew_overrides";

const CACHE_MS = 60_000;
const ROLE_ID_SET = new Set<string>(CREW_ROLE_IDS);

/** Chuỗi AI thật sự dùng cho một vai: ghi đè không rỗng thắng mặc định của sổ nhân sự. */
export function crewRoutes(id: CrewRoleId, overrides: CrewOverrides): Route[] {
  const override = overrides[id]?.models;
  return override && override.length > 0 ? override : roleById(id).models;
}

/** Vai có đang bật không: ghi đè thắng mặc định; vai không đánh dấu `optional` luôn bật trừ khi bị ghi đè tắt. */
export function roleEnabled(id: CrewRoleId, overrides: CrewOverrides): boolean {
  const override = overrides[id]?.enabled;
  return typeof override === "boolean" ? override : !roleById(id).optional;
}

let cache: { at: number; value: CrewOverrides } | null = null;

/** Đọc ghi đè đã lưu trên web, nhớ 60 giây để không truy vấn DB mỗi lần chọn AI theo vai. */
export async function loadCrewOverrides(fresh = false): Promise<CrewOverrides> {
  if (!fresh && cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  let overrides: CrewOverrides = {};
  if (process.env.DATABASE_URL) {
    const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, CREW_OVERRIDES_KEY)).catch(() => []);
    overrides = normalizeCrewOverrides(row?.value);
  }
  cache = { at: Date.now(), value: overrides };
  return overrides;
}

/** Lọc dữ liệu đã lưu: bỏ vai không có trong sổ nhân sự và route sai hình dạng, giữ lại phần hợp lệ. */
function normalizeCrewOverrides(raw: unknown): CrewOverrides {
  const src = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const overrides: CrewOverrides = {};
  for (const [key, entry] of Object.entries(src)) {
    if (!ROLE_ID_SET.has(key) || typeof entry !== "object" || entry === null) continue;
    const id = key as CrewRoleId;
    const { models, enabled } = entry as { models?: unknown; enabled?: unknown };
    const override: { models?: Route[]; enabled?: boolean } = {};
    if (Array.isArray(models)) override.models = normalizeRoutes(models);
    if (typeof enabled === "boolean") override.enabled = enabled;
    if (override.models || typeof override.enabled === "boolean") overrides[id] = override;
  }
  return overrides;
}

const ALL_PROVIDER_IDS: ProviderId[] = ["anthropic", "openai", "gemini", "claude-cli", "codex-cli", "gemini-cli", "openrouter"];

function normalizeRoutes(list: unknown[]): Route[] {
  return list.flatMap((item) => {
    const route = item as Partial<Route>;
    if (!route || !ALL_PROVIDER_IDS.includes(route.provider as ProviderId)) return [];
    return [{ provider: route.provider as ProviderId, model: typeof route.model === "string" ? route.model : "" }];
  });
}
