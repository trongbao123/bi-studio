import { isRouteAllowedForJob } from "@/lib/ai/job-policy";
import type { AiJobId } from "@/lib/ai/jobs";
import { DEFAULT_MODEL, PROVIDERS, type Route } from "@/lib/ai/routing";

/** Mọi route trong danh mục nhà cung cấp mà chính sách của việc cho phép — cùng luật server dùng khi lưu. */
export function pickerRoutes(job: AiJobId): Route[] {
  const catalog: Route[] = PROVIDERS.flatMap((provider) => [
    ...(DEFAULT_MODEL[provider.id] ? [] : [{ provider: provider.id, model: "" }]),
    ...provider.models.map((model) => ({ provider: provider.id, model })),
  ]);

  return catalog.filter((route) => isRouteAllowedForJob(job, route));
}

type SaveOutcome = { previous: string; requested: string; result: { ok?: string; error?: string } };

/** Giá trị ô chọn sau khi lưu: server từ chối thì quay về giá trị cũ, không giữ lựa chọn chưa được lưu. */
export function valueAfterSave({ previous, requested, result }: SaveOutcome): string {
  return result.error ? previous : requested;
}
