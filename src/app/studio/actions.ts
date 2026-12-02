"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/app/actions";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { normalizeRouteList, type Route } from "@/lib/ai/routing";
import { CREW_OVERRIDES_KEY, loadCrewOverrides, normalizeCrewOverrides, type CrewOverrides } from "@/lib/crew/overrides";
import type { CrewRoleId } from "@/lib/crew/roster";

/** Đầu vào `saveCrewOverrideAction` — hồ sơ vai gửi NGUYÊN trạng thái chuỗi AI + bật/tắt hiện có trên form (không chỉ phần đổi), tránh nhập nhằng ghi đè một phần. */
export type SaveCrewOverrideInput = { role: CrewRoleId; models: Route[]; enabled?: boolean };

/**
 * Lưu ghi đè chuỗi AI / bật-tắt một vai (hồ sơ `/studio/crew/[role]`, spec §10) vào
 * `app_settings["crew_overrides"]` — đọc ghi đè hiện có rồi chỉ thay phần của `role`, giữ nguyên các vai khác.
 */
export async function saveCrewOverrideAction(override: SaveCrewOverrideInput): Promise<ActionState> {
  try {
    const current = await loadCrewOverrides(true);
    const merged: CrewOverrides = { ...current, [override.role]: { models: normalizeRouteList(override.models), enabled: override.enabled } };
    const normalizedOverrides = normalizeCrewOverrides(merged);
    await db()
      .insert(appSettings)
      .values({ key: CREW_OVERRIDES_KEY, value: normalizedOverrides })
      .onConflictDoUpdate({ target: appSettings.key, set: { value: normalizedOverrides, updatedAt: new Date() } });
    revalidatePath(`/studio/crew/${override.role}`);
    revalidatePath("/studio/crew");
    return { ok: "Đã lưu." };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
