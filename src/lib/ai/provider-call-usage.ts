import { collectCliUsage } from "./cli-usage";
import { QuotaExhaustedError } from "./gemini";
import { buildCallLogRow } from "./call-log";
import { buildUsageDelta, recordJobUsage } from "./job-usage";
import type { AiJobId } from "./jobs";

/** Tuyến một lượt gọi provider trực tiếp: việc nào, nhà cung cấp nào, model nào. */
export type ProviderCallRoute = { job: AiJobId; provider: string; model: string };

/**
 * Chạy một lượt gọi provider KHÔNG đi qua router (vd Colorist cần file ảnh) và ghi một dòng `ai_job_usage` theo job:
 * token do CLI trả, thời gian, lỗi hoặc hết quota. Lỗi ném lại nguyên vẹn sau khi ghi.
 */
export async function recordProviderCall<T>({ job, provider, model }: ProviderCallRoute, call: () => Promise<T>): Promise<T> {
  const startedAt = Date.now();
  try {
    const { result, usage } = await collectCliUsage(call);
    const finished = { job, provider, model, ok: true, limited: false, durationMs: Date.now() - startedAt, usage };
    recordJobUsage(buildUsageDelta(finished), buildCallLogRow(finished));

    return result;
  } catch (error) {
    const limited = error instanceof QuotaExhaustedError;
    const usage = (error as { usage?: Parameters<typeof buildUsageDelta>[0]["usage"] }).usage ?? null;
    const finished = { job, provider, model, ok: false, limited, durationMs: Date.now() - startedAt, usage, error };
    recordJobUsage(buildUsageDelta(finished), buildCallLogRow(finished));

    throw error;
  }
}
