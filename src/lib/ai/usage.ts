import { AsyncLocalStorage } from "node:async_hooks";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { aiUsage } from "@/db/schema";
import type { AiJobId } from "./jobs";

/** Ngày quota hiện tại theo giờ Pacific (Google reset free tier lúc nửa đêm Pacific ≈ 14–15h Việt Nam). */
export function quotaDay(now = new Date()) {
  return now.toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
}

/** Tiền tố dòng đếm theo vai: bắt đầu bằng "_" nên mọi trang đọc ai_usage (classifyModel, notLike "\\_%") tự bỏ qua — không đụng UI, không cần migration. */
export const ROLE_USAGE_PREFIX = "_role:";

/** Việc đang gọi AI — `RouterProvider` đặt quanh mỗi lần gọi, `recordUsage` đọc ra mà không phải đổi chữ ký các provider. */
const currentJob = new AsyncLocalStorage<AiJobId>();

/** Chạy `fn` gắn nhãn việc: mọi `recordUsage` bên trong ghi thêm dòng đếm theo việc. `job` rỗng thì chạy thẳng. */
export function withJob<T>(job: AiJobId | undefined, fn: () => Promise<T>): Promise<T> {
  return job ? currentJob.run(job, fn) : fn();
}

/** Khoá dòng đếm theo vai: `_role:film-editor:claude-opus-5-5 (gói)`. */
export function roleUsageKey(role: string, model: string): string {
  return `${ROLE_USAGE_PREFIX}${role}:${model}`;
}

/** Ghi nhận 1 lượt gọi (hoặc 1 lần bị chặn vì hết quota). Lỗi ghi log không được làm hỏng việc chính. */
export async function recordUsage(model: string, limited: boolean) {
  if (!process.env.DATABASE_URL) return;
  const role = currentJob.getStore();
  try {
    const bump = (key: string, isLimited: boolean) =>
      db()
        .insert(aiUsage)
        .values({ day: quotaDay(), model: key, calls: isLimited ? 0 : 1, limited: isLimited })
        .onConflictDoUpdate({
          target: [aiUsage.day, aiUsage.model],
          set: isLimited ? { limited: true } : { calls: sql`${aiUsage.calls} + 1` },
        });
    await bump(model, limited);
    if (role && !limited) await bump(roleUsageKey(role, model), false);
  } catch (e) {
    console.warn("Không ghi được usage:", e);
  }
}
