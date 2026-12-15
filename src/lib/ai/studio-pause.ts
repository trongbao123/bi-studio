import { setTimeout as delay } from "node:timers/promises";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";

const PAUSE_KEY = "studio_ai_paused";
const POLL_INTERVAL_MS = 15_000;
let pendingRead: Promise<boolean> | undefined;

async function readPauseSetting(): Promise<boolean> {
  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, PAUSE_KEY));
  if (!row) return false;
  if (typeof row.value !== "boolean") throw new Error("Không đọc được trạng thái tạm ngưng AI của Studio.");
  return row.value;
}

/** Chỉ gộp những lần đọc đang diễn ra. Worker mới phải nhìn thấy quyết định vừa lưu. */
export function studioAiPaused(): Promise<boolean> {
  if (!process.env.DB_URL && !process.env.DATABASE_URL && process.env.NODE_ENV !== "production" && process.env.GITHUB_ACTIONS !== "true") {
    return Promise.resolve(false);
  }
  pendingRead ??= readPauseSetting().finally(() => { pendingRead = undefined; });
  return pendingRead;
}

/** Lưu trạng thái đích để gửi lại cùng yêu cầu không đảo ngược quyết định của chủ kênh. */
export async function setStudioAiPaused(paused: boolean): Promise<void> {
  await db().insert(appSettings).values({ key: PAUSE_KEY, value: paused })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: paused, updatedAt: new Date() } });
}

/** Worker giữ nguyên công việc đang chạy; request web trả về ngay để người dùng có thể tiếp tục sau. */
export async function waitForStudioAi(signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  while (await studioAiPaused()) {
    if (process.env.GITHUB_ACTIONS !== "true") throw new Error("Studio đang tạm ngưng AI. Tiếp tục AI trước khi chạy lại.");

    await delay(POLL_INTERVAL_MS, undefined, { signal });
  }
  signal?.throwIfAborted();
}
