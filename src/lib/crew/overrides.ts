/** Ghi đè chuỗi AI / bật-tắt vai trên trang Quy trình, lưu trong `app_settings["crew_overrides"]`. */

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { describeJobChain, resolveJobChain, type JobChain, type JobOverrides } from "@/lib/ai/job-routing";
import { jobById, type AiJobId } from "@/lib/ai/jobs";
import { CREW_ROLE_IDS, roleById, type CrewRoleId } from "./roster";

/** Ghi đè theo vai: `enabled` thắng mặc định bật/tắt của vai; `limit` là trần clip của Video Artist. Chuỗi AI nằm ở `ai_job_routes` (xem `job-routing.ts`). */
export type CrewOverrides = Partial<Record<CrewRoleId, CrewOverrideEntry>>;

export const CREW_OVERRIDES_KEY = "crew_overrides";

const CACHE_MS = 60_000;
const ROLE_ID_SET = new Set<string>(CREW_ROLE_IDS);

/** Việc văn bản đầu tiên của vai (chuỗi AI "chính" của vai trên web); `null` khi vai chỉ có việc local hoặc không dùng AI. */
export function primaryTextJob(id: CrewRoleId): AiJobId | null {
  return roleById(id).jobs.find((job) => jobById(job).kind === "text") ?? null;
}

/** Một việc AI của vai, dạng dữ liệu thuần để truyền xuống component client: nhãn việc + chuỗi hiệu lực dạng chữ. */
export type RoleJobView = { job: AiJobId; label: string; chain: string };

/** Mọi việc AI của vai kèm chuỗi hiệu lực (kể cả việc local: hiện engine). Rỗng khi vai không dùng AI. */
export function roleJobViews(id: CrewRoleId, overrides: JobOverrides): RoleJobView[] {
  return roleById(id).jobs.map((job) => ({ job, label: jobById(job).label, chain: describeJobChain(job, overrides) }));
}

/** Chuỗi hiệu lực của việc văn bản chính của vai — cùng `resolveJobChain` mà RouterProvider dùng, nên web == backend. */
export function roleJobChain(id: CrewRoleId, overrides: JobOverrides): JobChain | null {
  const job = primaryTextJob(id);
  return job ? resolveJobChain(job, overrides) : null;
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

/** Phần ghi đè sẽ ghi vào DB cho một vai — `undefined` ở từng trường nghĩa là "không ghi đè, dùng mặc định". */
export type CrewOverrideEntry = { enabled?: boolean; limit?: number };

/** Trạng thái bật/tắt người dùng vừa chọn trên form hồ sơ vai — đầu vào `pruneOverrideToChanges`. */
export type DesiredCrewOverride = { enabled?: boolean };

/**
 * Chỉ giữ phần ghi đè THỰC SỰ khác mặc định của sổ nhân sự trước khi lưu — `enabled` trùng mặc định
 * (vai bắt buộc luôn bật; vai tuỳ chọn không ghi đè thì tắt, xem `roleEnabled`) thì bỏ. Không làm vậy thì lưu
 * lại đúng mặc định hiện tại cũng tạo một dòng "ghi đè" — mặc định đổi sau sẽ không áp dụng được cho vai đã lưu.
 */
export function pruneOverrideToChanges(id: CrewRoleId, desired: DesiredCrewOverride): CrewOverrideEntry {
  const enabled = roleById(id).optional && desired.enabled ? true : undefined;
  return { enabled };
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

/** Lọc dữ liệu đã lưu: bỏ vai không có trong sổ nhân sự, bỏ khoá `models` cũ (chuỗi AI nay ở `ai_job_routes`), giữ `enabled`/`limit` hợp lệ. */
export function normalizeCrewOverrides(raw: unknown): CrewOverrides {
  const src = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const overrides: CrewOverrides = {};
  for (const [key, entry] of Object.entries(src)) {
    if (!ROLE_ID_SET.has(key) || typeof entry !== "object" || entry === null) continue;
    const id = key as CrewRoleId;
    const { enabled, limit } = entry as Record<string, unknown>;
    const override: CrewOverrideEntry = {};
    if (typeof enabled === "boolean") override.enabled = enabled;
    if (id === "video-artist" && typeof limit === "number" && Number.isSafeInteger(limit) && limit > 0) override.limit = limit;
    if (override.enabled !== undefined || override.limit !== undefined) overrides[id] = override;
  }
  return overrides;
}
