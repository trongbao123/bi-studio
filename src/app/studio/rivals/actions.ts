"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { undoRivalSamples } from "@/lib/story/life-rival-store";
import { isStudioAuthorized } from "@/lib/studio-auth";

/** Trang Đối thủ, nơi nút hoàn tác nằm. */
const RIVALS_PATH = "/studio/rivals";

/** Tham số trang báo kết quả hoàn tác. */
const UNDO_RESULT_PARAM = "hoantac";

/** Hoàn tác mẫu đối thủ về bản trước; chỉ chủ Studio được gọi. */
export async function undoRivalSamplesAction(): Promise<void> {
  if (!(await isStudioAuthorized())) {
    redirect(`${RIVALS_PATH}?${UNDO_RESULT_PARAM}=auth`);
  }

  const restored = await undoRivalSamples();
  const outcome = restored ? "ok" : "none";

  revalidatePath(RIVALS_PATH);
  redirect(`${RIVALS_PATH}?${UNDO_RESULT_PARAM}=${outcome}`);
}
