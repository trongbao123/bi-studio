"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sql } from "drizzle-orm";

import { attempt, type ActionState } from "@/app/actions";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { crewRoutes, loadCrewOverrides } from "@/lib/crew/overrides";
import { isCrewRoleId, roleById } from "@/lib/crew/roster";
import { saveCrewOverrideAction } from "@/app/studio/actions";
import { QC_THRESHOLDS_KEY } from "@/lib/crew/qc-score";

const policySchema = z.enum(["auto", "approve", "hybrid"]);
const scoreSchema = z.string().trim().min(1).pipe(z.coerce.number<string>().min(0).max(100));
const workflowSettingsSchema = z.object({
  pass: scoreSchema,
  light: scoreSchema,
  revise: scoreSchema,
  historyPolicy: policySchema,
  lifePolicy: policySchema,
}).refine(({ pass, light, revise }) => pass > light && light > revise, "Cần ngưỡng đạt > sửa nhẹ > sửa lại.");

export async function saveWorkflowSettings(_: ActionState, form: FormData): Promise<ActionState> {
  const parsed = workflowSettingsSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Kiểm tra lại chính sách đăng và thứ tự ngưỡng QC (0–100)." };

  const { pass, light, revise, historyPolicy, lifePolicy } = parsed.data;
  return attempt(async () => {
    await db().insert(appSettings).values([
      { key: QC_THRESHOLDS_KEY, value: { pass, light, revise } },
      { key: "publish_policy", value: { "lich-su": historyPolicy, "chuyen-doi": lifePolicy } },
    ]).onConflictDoUpdate({
      target: appSettings.key,
      set: { value: sql`excluded.value`, updatedAt: new Date() },
    });
    revalidatePath("/studio/workflow");
    return "Đã lưu quy trình.";
  });
}

export async function setWorkflowRole(_: ActionState, form: FormData): Promise<ActionState> {
  const role = form.get("role");
  const enabled = form.get("enabled");
  if (typeof role !== "string" || !isCrewRoleId(role) || !roleById(role).optional) {
    return { error: "Vai này không thể bật hoặc tắt." };
  }
  if (enabled !== "true" && enabled !== "false") return { error: "Trạng thái không hợp lệ." };
  const overrides = await loadCrewOverrides(true);
  const savedOverride = await saveCrewOverrideAction({ role, enabled: enabled === "true", models: crewRoutes(role, overrides) });
  if (savedOverride.ok) revalidatePath("/studio/workflow");
  return savedOverride;
}
