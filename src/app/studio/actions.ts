"use server";

import { revalidatePath } from "next/cache";
import { attempt, type ActionState } from "@/app/actions";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { normalizeRouteList } from "@/lib/ai/routing";
import { CREW_OVERRIDES_KEY, loadCrewOverrides, normalizeCrewOverrides, pruneOverrideToChanges, setCrewOverridesCache, type CrewOverrides, type DesiredCrewOverride } from "@/lib/crew/overrides";
import { isCrewRoleId, roleById } from "@/lib/crew/roster";

/**
 * Đầu vào `saveCrewOverrideAction`. `role` là `string` (không phải `CrewRoleId`) vì đây là biên server action —
 * giá trị qua JSON từ client, kiểu TypeScript phía gọi không chặn được giá trị sai lúc chạy thật, phải tự kiểm.
 */
export type SaveCrewOverrideInput = { role: string } & DesiredCrewOverride;

/**
 * Lưu ghi đè chuỗi AI / bật-tắt một vai (hồ sơ `/studio/crew/[role]`, spec §10) vào
 * `app_settings["crew_overrides"]`. Chỉ ghi phần THỰC SỰ khác mặc định sổ nhân sự (`pruneOverrideToChanges`) —
 * gửi đúng mặc định không tạo ghi đè. `enabled` chỉ nhận cho vai `optional`; vai khác gửi `enabled` là lỗi
 * input (không phải lỗi hạ tầng) nên trả trước khi vào `attempt`.
 */
export async function saveCrewOverrideAction(override: SaveCrewOverrideInput): Promise<ActionState> {
  if (!isCrewRoleId(override.role)) return { error: `Không có vai "${override.role}" trong sổ nhân sự.` };
  const role = roleById(override.role);
  if (override.enabled !== undefined && !role.optional) return { error: `Vai "${role.title}" không tuỳ chọn — không bật/tắt được.` };

  return attempt(async () => {
    const current = await loadCrewOverrides(true);
    const normalizedModels = normalizeRouteList(override.models);
    const pruned = pruneOverrideToChanges(role.id, { models: normalizedModels, enabled: override.enabled });

    const merged: CrewOverrides = { ...current };
    const limit = current[role.id]?.limit;
    if (pruned.models !== undefined || pruned.enabled !== undefined || limit !== undefined) merged[role.id] = { ...pruned, limit };
    else delete merged[role.id];

    const normalizedOverrides = normalizeCrewOverrides(merged);
    await db()
      .insert(appSettings)
      .values({ key: CREW_OVERRIDES_KEY, value: normalizedOverrides })
      .onConflictDoUpdate({ target: appSettings.key, set: { value: normalizedOverrides, updatedAt: new Date() } });
    setCrewOverridesCache(normalizedOverrides);

    revalidatePath(`/studio/crew/${role.id}`);
    revalidatePath("/studio/crew");
    return "Đã lưu.";
  });
}
