import { AsyncLocalStorage } from "node:async_hooks";
import type { CliKind } from "./cli";
import { classifyAny, lastJson } from "./cli-output";
import type { CliUsage } from "./job-usage";

/** Nguồn đọc token: ba CLI có xuất JSON, và Antigravity (stdout chữ thuần, không có token). */
export type UsageSource = CliKind | "antigravity";

const asCount = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);

function claudeUsage(stdout: string): CliUsage | null {
  const json = lastJson(stdout);
  const usage = json?.usage as Record<string, unknown> | undefined;
  const fresh = asCount(usage?.input_tokens);
  const tokensOut = asCount(usage?.output_tokens);
  if (fresh === null || tokensOut === null) return null;
  const cached = (asCount(usage?.cache_creation_input_tokens) ?? 0) + (asCount(usage?.cache_read_input_tokens) ?? 0);
  return { tokensIn: fresh + cached, tokensOut, costUsd: asCount(json?.total_cost_usd) };
}

function geminiUsage(stdout: string): CliUsage | null {
  const models = ((lastJson(stdout)?.stats as { models?: Record<string, { tokens?: Record<string, unknown> }> } | undefined)?.models) ?? {};
  const counts = Object.values(models).map((model) => ({ prompt: asCount(model.tokens?.prompt), candidates: asCount(model.tokens?.candidates) }));
  const known = counts.filter((entry) => entry.prompt !== null && entry.candidates !== null);
  if (!known.length) return null;
  return { tokensIn: known.reduce((sum, entry) => sum + entry.prompt!, 0), tokensOut: known.reduce((sum, entry) => sum + entry.candidates!, 0), costUsd: null };
}

function parseJsonLines(stdout: string): Record<string, unknown>[] {
  return stdout.split("\n").flatMap((line) => {
    try {
      const event = JSON.parse(line) as unknown;
      return event && typeof event === "object" ? [event as Record<string, unknown>] : [];
    } catch {
      return [];
    }
  });
}

function codexUsage(stdout: string): CliUsage | null {
  const completed = parseJsonLines(stdout).filter((event) => event.type === "turn.completed").at(-1);
  const usage = completed?.usage as Record<string, unknown> | undefined;
  const tokensIn = asCount(usage?.input_tokens);
  const tokensOut = asCount(usage?.output_tokens);
  if (tokensIn === null || tokensOut === null) return null;
  return { tokensIn, tokensOut, costUsd: null };
}

/** Token và chi phí một lượt từ stdout của CLI; không đọc được thì null (không bịa, không 0). */
export function extractCliUsage(source: UsageSource, stdout: string): CliUsage | null {
  if (source === "claude") return claudeUsage(stdout);
  if (source === "gemini") return geminiUsage(stdout);
  if (source === "codex") return codexUsage(stdout);
  return null;
}

/** Lời lỗi trong luồng sự kiện `codex exec --json`: mọi `message` của sự kiện lỗi / lượt thất bại. */
function codexEventMessages(stdout: string): string[] {
  return parseJsonLines(stdout).flatMap((event) => {
    const error = event.error as { message?: unknown } | undefined;
    const messages = [event.type === "error" ? event.message : undefined, error?.message];
    return messages.filter((message): message is string => typeof message === "string");
  });
}

/**
 * Phân loại lỗi của `codex exec --json` từ TOÀN BỘ luồng sự kiện JSON (đã giải escape), không chỉ 300 ký tự cuối như đường
 * chữ thuần — chữ "usage limit" hay mã 401 không bị nhiễu "Reconnecting…" đẩy ra ngoài. Có sự kiện lỗi thì chỉ tin sự kiện
 * (stderr lặp lại lời nhắc nên dễ nhận nhầm); không có thì dùng đuôi stderr.
 */
export function classifyCodexJsonFailure(stdout: string, stderr: string): Error {
  const events = [...new Set(codexEventMessages(stdout))];
  return classifyAny("codex", events.length ? events : [stderr.slice(-STDERR_TAIL_CHARS)]);
}

const STDERR_TAIL_CHARS = 600;

type CliUsageAccumulator = { usage: CliUsage | null };

const collectors = new AsyncLocalStorage<CliUsageAccumulator>();

const addKnown = (a: number | null, b: number | null): number | null => (a === null && b === null ? null : (a ?? 0) + (b ?? 0));

/** Provider báo token của một lần gọi CLI vào collector của lượt hiện tại (không có collector thì bỏ qua). */
export function reportCliUsage(usage: CliUsage | null): void {
  const accumulator = collectors.getStore();
  if (!accumulator || !usage) return;
  const total = accumulator.usage;
  accumulator.usage = {
    tokensIn: addKnown(total?.tokensIn ?? null, usage.tokensIn),
    tokensOut: addKnown(total?.tokensOut ?? null, usage.tokensOut),
    costUsd: addKnown(total?.costUsd ?? null, usage.costUsd),
  };
}

/** Lỗi ném từ lượt gọi, kèm token đã thu được trước khi lỗi. */
export type CollectedFailure = Error & { usage: CliUsage | null };

/**
 * Chạy một lượt gọi AI và gom token của MỌI lần gọi CLI bên trong (kể cả lần thử lại JSON sai). Mỗi lượt có collector riêng
 * theo AsyncLocalStorage nên gọi song song trên cùng instance provider không đè số của nhau.
 */
export async function collectCliUsage<T>(call: () => Promise<T>): Promise<{ result: T; usage: CliUsage | null }> {
  const accumulator: CliUsageAccumulator = { usage: null };
  try {
    const result = await collectors.run(accumulator, call);
    return { result, usage: accumulator.usage };
  } catch (error) {
    throw Object.assign(error instanceof Error ? error : new Error(String(error)), { usage: accumulator.usage });
  }
}
