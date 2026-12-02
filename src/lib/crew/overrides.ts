/** Ghi đè chuỗi AI / bật-tắt vai trên trang Quy trình, lưu trong `app_settings["crew_overrides"]`. */

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { accountGeminiRoutes, normalizeRouteList, PROVIDERS, type Route } from "@/lib/ai/routing";
import { CREW_ROLE_IDS, roleById, type CrewRoleId } from "./roster";

/** Nhãn hiện ở thẻ Nhân sự AI cho vai không có chuỗi AI văn bản (vẽ ảnh/giọng đọc/code — xem TSDoc `CrewRole.models`). */
const NO_TEXT_CHAIN_LABEL = "code/kho";

/** Ghi đè theo vai: `models` thắng chuỗi AI mặc định khi không rỗng, `enabled` thắng mặc định bật/tắt của vai. */
export type CrewOverrides = Partial<Record<CrewRoleId, CrewOverrideEntry>>;

export const CREW_OVERRIDES_KEY = "crew_overrides";

const CACHE_MS = 60_000;
const ROLE_ID_SET = new Set<string>(CREW_ROLE_IDS);

/** Chuỗi AI thật sự dùng cho một vai: ghi đè không rỗng thắng mặc định của sổ nhân sự. */
export function crewRoutes(id: CrewRoleId, overrides: CrewOverrides): Route[] {
  const override = overrides[id]?.models;
  const routes = override?.length ? override : roleById(id).models;
  return accountGeminiRoutes(routes);
}

/**
 * Vai có đang bật không: chỉ vai đánh dấu `optional` (§5.1) mới bật/tắt được trên trang Quy trình —
 * vai bắt buộc (không `optional`) luôn bật, bỏ qua ghi đè `enabled` nếu có (dữ liệu cũ/sai).
 */
export function roleEnabled(id: CrewRoleId, overrides: CrewOverrides): boolean {
  const role = roleById(id);
  if (!role.optional) return true;
  const override = overrides[id]?.enabled;
  return typeof override === "boolean" ? override : false;
}

/** Nhãn ngắn cho chuỗi AI đang dùng của một vai — hiện ở thẻ lưới `/studio/crew`: AI chính (+ model nếu chọn riêng), hoặc `NO_TEXT_CHAIN_LABEL` cho vai không có chuỗi AI văn bản. */
export function primaryRouteLabel(id: CrewRoleId, overrides: CrewOverrides): string {
  const [first] = crewRoutes(id, overrides);
  if (!first) return NO_TEXT_CHAIN_LABEL;
  const providerLabel = PROVIDERS.find((p) => p.id === first.provider)?.label ?? first.provider;
  return first.model ? `${providerLabel} · ${first.model}` : providerLabel;
}

/** Hai chuỗi AI có giống nhau không (cùng thứ tự, cùng provider + model) — dùng để biết người dùng có thực sự đổi chuỗi hay chỉ lưu lại đúng mặc định. */
function routesEqual(a: Route[], b: Route[]): boolean {
  return a.length === b.length && a.every((route, i) => route.provider === b[i].provider && route.model === b[i].model);
}

/** Phần ghi đè sẽ ghi vào DB cho một vai — `undefined` ở từng trường nghĩa là "không ghi đè, dùng mặc định". */
export type CrewOverrideEntry = { models?: Route[]; enabled?: boolean; limit?: number };

/** Trạng thái chuỗi AI + bật/tắt người dùng vừa chọn trên form hồ sơ vai — đầu vào `pruneOverrideToChanges`. */
export type DesiredCrewOverride = { models: Route[]; enabled?: boolean };

/**
 * Chỉ giữ phần ghi đè THỰC SỰ khác mặc định của sổ nhân sự trước khi lưu — `models` trùng `role.models` hoặc
 * `enabled` trùng mặc định (vai bắt buộc luôn bật; vai tuỳ chọn không ghi đè thì tắt, xem `roleEnabled`) thì bỏ.
 * Không làm vậy thì lưu lại đúng mặc định hiện tại cũng tạo một dòng "ghi đè" — mặc định đổi sau (sửa
 * `roster-front.ts`/`roster-back.ts`) sẽ không áp dụng được cho vai đã lưu ghi đè trùng mặc định cũ.
 */
export function pruneOverrideToChanges(id: CrewRoleId, desired: DesiredCrewOverride): CrewOverrideEntry {
  const role = roleById(id);
  const models = routesEqual(desired.models, role.models) ? undefined : desired.models;
  const enabled = role.optional && desired.enabled ? true : undefined;
  return { models, enabled };
}

let cache: { at: number; value: CrewOverrides } | null = null;

/**
 * Cập nhật cache ngay sau khi lưu ghi đè (server action) — không gọi thì `loadCrewOverrides(false)` trong
 * `CACHE_MS` kế tiếp vẫn trả bản cũ dù DB đã ghi xong (bug review round 1: trang hồ sơ không thấy ngay giá trị
 * vừa lưu).
 */
export function setCrewOverridesCache(value: CrewOverrides): void {
  cache = { at: Date.now(), value };
}

/** Read the persisted routing configuration for live operator surfaces. Database failures reach the route error boundary. */
export async function readWorkforceOverrides(): Promise<CrewOverrides> {
  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, CREW_OVERRIDES_KEY));
  return normalizeCrewOverrides(row?.value);
}

/** Đọc ghi đè đã lưu trên web, nhớ 60 giây để không truy vấn DB mỗi lần chọn AI theo vai. */
export async function loadCrewOverrides(fresh = false): Promise<CrewOverrides> {
  if (!fresh && cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  let overrides: CrewOverrides = {};
  if (process.env.DB_URL || process.env.DATABASE_URL) {
    overrides = await readWorkforceOverrides().catch(() => ({}));
  }
  cache = { at: Date.now(), value: overrides };
  return overrides;
}

/** Lọc dữ liệu đã lưu: bỏ vai không có trong sổ nhân sự và route sai hình dạng, giữ lại phần hợp lệ. */
export function normalizeCrewOverrides(raw: unknown): CrewOverrides {
  const src = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const overrides: CrewOverrides = {};
  for (const [key, entry] of Object.entries(src)) {
    if (!ROLE_ID_SET.has(key) || typeof entry !== "object" || entry === null) continue;
    const id = key as CrewRoleId;
    const { models, enabled, limit } = entry as Record<string, unknown>;
    const override: CrewOverrideEntry = {};
    if (Array.isArray(models)) override.models = normalizeRouteList(models);
    if (typeof enabled === "boolean") override.enabled = enabled;
    if (id === "video-artist" && typeof limit === "number" && Number.isSafeInteger(limit) && limit > 0) override.limit = limit;
    if (override.models || override.enabled !== undefined || override.limit !== undefined) overrides[id] = override;
  }
  return overrides;
}
