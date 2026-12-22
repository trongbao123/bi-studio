"use server";

import { sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { attempt, type ActionState } from "@/app/actions";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { assertChainAllowed, JOB_ROUTES_KEY, normalizeJobOverrides, setJobOverridesCache } from "@/lib/ai/job-routing";
import { isAiJobId, jobById } from "@/lib/ai/jobs";
import { accountGeminiRoutes, normalizeRouteList, type Route } from "@/lib/ai/routing";
import { isStudioAuthorized } from "@/lib/studio-auth";

/**
 * Đầu vào `saveJobRoutesAction`. `job` và `routes` là kiểu rộng vì đây là biên server action:
 * giá trị đến từ client qua JSON nên phải kiểm lại lúc chạy.
 */
export type SaveJobRoutesInput = { job: string; routes: unknown };

const sameChain = (a: readonly Route[], b: readonly Route[]) =>
  a.length === b.length && a.every((route, i) => route.provider === b[i].provider && route.model === b[i].model);

/**
 * Lưu chuỗi AI của một việc vào `app_settings["ai_job_routes"]`. Chuỗi rỗng hoặc trùng mặc định thì xoá ghi đè
 * của việc đó. Chính sách chạy ở server (`assertChainAllowed` chế độ reject) — không tin client.
 */
export async function saveJobRoutesAction(request: SaveJobRoutesInput): Promise<ActionState> {
  if (!(await isStudioAuthorized())) return { error: "Cần đăng nhập." };
  if (!isAiJobId(request.job)) return { error: `Không có việc AI "${request.job}".` };
  const job = request.job;
  const def = jobById(job);
  if (def.kind === "local") return { error: `Việc "${job}" chạy engine cố định (${def.localEngine}), không có chuỗi AI để sửa.` };
  if (!Array.isArray(request.routes)) return { error: "Chuỗi AI không hợp lệ." };
  const routes = accountGeminiRoutes(normalizeRouteList(request.routes));
  if (routes.length !== request.routes.length) return { error: "Chuỗi AI có tuyến không hợp lệ hoặc quá dài." };

  const keys = routes.map((route) => `${route.provider}\u0000${route.model}`);
  if (new Set(keys).size !== keys.length) return { error: "Chuỗi AI có tuyến trùng nhau — mỗi nguồn chỉ nên xuất hiện một lần." };

  return attempt(async () => {
    const accepted = assertChainAllowed(job, routes, "reject").routes;
    const isOverride = accepted.length > 0 && !sameChain(accepted, def.chain);
    const settings = sql`case when jsonb_typeof(${appSettings.value}) = 'object' then ${appSettings.value} else '{}'::jsonb end`;
    const nextSettings = isOverride
      ? sql`jsonb_set((${settings}), array[${job}]::text[], ${JSON.stringify(accepted)}::jsonb, true)`
      : sql`(${settings}) - ${job}`;
    const [saved] = await db()
      .insert(appSettings)
      .values({ key: JOB_ROUTES_KEY, value: isOverride ? { [job]: accepted } : {} })
      .onConflictDoUpdate({ target: appSettings.key, set: { value: nextSettings, updatedAt: new Date() } })
      .returning({ value: appSettings.value });
    setJobOverridesCache(normalizeJobOverrides(saved?.value));
    revalidatePath("/studio/ai");
    revalidatePath("/settings/ai");
    revalidatePath("/videos", "layout");
    return "Đã lưu.";
  });
}
