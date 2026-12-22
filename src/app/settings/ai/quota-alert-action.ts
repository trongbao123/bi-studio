"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/app/actions";
import { writeQuotaAlertPref } from "@/lib/quota-alert-store";
import { isStudioAuthorized } from "@/lib/studio-auth";

/** Trang cần làm mới sau khi đổi công tắc. */
const SETTINGS_PATH = "/settings/ai";

/** Chữ báo đã bật. */
const MESSAGE_ENABLED = "Đã bật thông báo hạn mức sắp cạn.";

/** Chữ báo đã tắt. */
const MESSAGE_DISABLED = "Đã tắt thông báo hạn mức sắp cạn.";

/**
 * Bật hoặc tắt thông báo "Hạn mức sắp cạn"; chỉ nhận đúng true/false.
 * @param enabled - trạng thái mong muốn
 * @returns kết quả để form hiện
 */
export async function setQuotaAlertPrefAction(enabled: unknown): Promise<ActionState> {
  if (!(await isStudioAuthorized())) {
    return { error: "Cần đăng nhập." };
  }

  if (typeof enabled !== "boolean") {
    return { error: "Giá trị thông báo không hợp lệ." };
  }

  try {
    await writeQuotaAlertPref(enabled);
  } catch (error) {
    console.warn("không lưu được công tắc hạn mức sắp cạn", error);

    return { error: "Không lưu được. Vui lòng thử lại." };
  }

  revalidatePath(SETTINGS_PATH);

  const okMessage = enabled ? MESSAGE_ENABLED : MESSAGE_DISABLED;

  return { ok: okMessage };
}
