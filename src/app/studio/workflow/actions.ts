"use server";

import { isStudioAuthorized } from "@/lib/studio-auth";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sql } from "drizzle-orm";

import { attempt, type ActionState } from "@/app/actions";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { isCrewRoleId, roleById } from "@/lib/crew/roster";
import { saveCrewOverrideAction } from "@/app/studio/actions";
import { PUBLISH_POLICY_KEY } from "@/lib/crew/publish-policy";import { PUBLISH_POLICIES, QC_THRESHOLDS_KEY } from "@/lib/crew/qc-score";

const policySchema = z.enum(PUBLISH_POLICIES);
const MAX_QC_SCORE = 100;
const scoreSchema = z.string().trim().min(1).pipe(z.coerce.number<string>().min(0).max(MAX_QC_SCORE));
const workflowSettingsSchema = z.object({
  pass: scoreSchema,
  light: scoreSchema,
  revise: scoreSchema,
  historyPolicy: policySchema,
  lifePolicy: policySchema,
}).refine(({ pass, light, revise }) => pass > light && light > revise, "Cần ngưỡng đạt > sửa nhẹ > sửa lại.");

/** Lưu ngưỡng QC và chính sách đăng trong một lần ghi; gộp vào giá trị cũ nên kênh không có trên form được giữ. */
export async function saveWorkflowSettings(_: ActionState, form: FormData): Promise<ActionState> {
  if (!(await isStudioAuthorized())) return { error: "Cần đăng nhập." };
  const parsed = workflowSettingsSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Kiểm tra lại chính sách đăng và thứ tự ngưỡng QC (0–100)." };

  const { pass, light, revise, historyPolicy, lifePolicy } = parsed.data;

  return attempt(async () => {
    await db().insert(appSettings).values([
      { key: QC_THRESHOLDS_KEY, value: { pass, light, revise } },
      { key: PUBLISH_POLICY_KEY, value: { "lich-su": historyPolicy, "chuyen-doi": lifePolicy } },
    ]).onConflictDoUpdate({
      target: appSettings.key,
      set: { value: sql`case when jsonb_typeof(${appSettings.value}) = 'object' then ${appSettings.value} || excluded.value else excluded.value end`, updatedAt: new Date() },
    });
    revalidatePath("/studio/workflow");

    return "Đã lưu quy trình.";
  });
}

/** Change an optional role without replacing its configured model chain or clip limit. */
export async function setWorkflowRole(_: ActionState, form: FormData): Promise<ActionState> {
  const role = form.get("role");
  const enabled = form.get("enabled");
  if (typeof role !== "string" || !isCrewRoleId(role) || !roleById(role).optional) {
    return { error: "Vai này không thể bật hoặc tắt." };
  }
  if (enabled !== "true" && enabled !== "false") return { error: "Trạng thái không hợp lệ." };
  const savedOverride = await saveCrewOverrideAction({ role, enabled: enabled === "true" });
  if (savedOverride.ok) revalidatePath("/studio/workflow");
  return savedOverride;
}
