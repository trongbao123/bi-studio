import { eq } from "drizzle-orm";
import { markChapterWriteAiStarted } from "./chapter-write-scope";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { AnthropicProvider } from "./anthropic";
import { GeminiProvider, QuotaExhaustedError } from "./gemini";
import { OpenAIProvider } from "./openai";
import { OpenRouterProvider } from "./openrouter";
import { antigravityBinary, CliProvider, cliReady, type CliKind } from "./cli";
import { collectCliUsage } from "./cli-usage";
import { buildCallLogRow } from "./call-log";
import { buildUsageDelta, recordJobUsage, type CliUsage } from "./job-usage";
import { isAiJobId, jobById, type AiJobId } from "./jobs";
import { loadJobOverrides, resolveJobChain } from "./job-routing";
import { DEFAULT_MODEL, IMAGE_ROUTING_KEY, normalizeImageRouting, PROVIDERS, type ImageRoute, type ProviderId, type Route } from "./routing";
import type { RoutedJsonRequest, RoutedTextProvider, RoutedTextRequest, TextProvider } from "./types";
import { loadSecrets, saveSecret } from "@/lib/secrets";
import { CODEX_ACCOUNTS } from "@/lib/constants/codex-account.constant";

export type { TextProvider } from "./types";
export { QuotaExhaustedError } from "./gemini";

const list = (v: string | undefined, d: string) => (v ?? d).split(",").map((m) => m.trim()).filter(Boolean);
/** Model Gemini API hạng "quality" theo thứ tự ưu tiên — vai nào cần model mặc định (vd QC xem video) lấy phần tử đầu, không tự đặt tên model mới. */
export const GEMINI_QUALITY = list(process.env.GEMINI_MODELS, "gemini-3.8-flash,gemini-3.6-flash,gemini-3-flash-preview,gemini-3.5-flash-lite,gemma-4-31b-it");
const GEMINI_CHEAP = list(process.env.GEMINI_CHEAP_MODELS, "gemini-3.1-flash-lite,gemini-3.5-flash-lite,gemma-4-31b-it,gemini-3-flash-preview");

/** Tài khoản Codex ứng với secret `env` (CODEX_TEXT_AUTH_JSON → Plus); secret của CLI khác thì không có. */
const codexAccountOf = (env: string) => Object.values(CODEX_ACCOUNTS).find((account) => account.env === env);

const infoOf = (p: ProviderId) => PROVIDERS.find((x) => x.id === p)!;
function keyOf(provider: ProviderId): string | undefined {
  if (provider === "gemini-cli" && antigravityBinary()) return "antigravity-account";
  return process.env[infoOf(provider).env];
}

/** Nhà cung cấp nào đã có key / đăng nhập gói (để hiện trên giao diện). */
export function availableProviders(): ProviderId[] {
  return PROVIDERS.filter((p) => keyOf(p.id)).map((p) => p.id);
}

/** Gọi được ngay tại nơi đang chạy: có key, và nếu là gói qua CLI thì máy phải có CLI (GitHub Actions; Vercel không có). */
export function canRun(p: ProviderId) {
  const cli = infoOf(p).cli as CliKind | undefined;
  return Boolean(keyOf(p)) && (!cli || cliReady(cli));
}

// Giữ instance theo (provider, model) để nhớ model Gemini nào đã hết quota trong suốt tiến trình.
const cache = new Map<string, TextProvider>();

export function providerFor(route: Route): TextProvider {
  const model = route.model || DEFAULT_MODEL[route.provider];
  const key = keyOf(route.provider)!;
  // Kèm đuôi key: đổi key trên trang Cài đặt AI thì tạo client mới.
  const id = `${route.provider}:${model}:${key.slice(-6)}`;
  let p = cache.get(id);
  if (!p) {
    const cli = infoOf(route.provider).cli as CliKind | undefined;
    const env = infoOf(route.provider).env;
    if (cli) p = new CliProvider(cli, key, model, (fresh) => saveSecret(env, fresh), codexAccountOf(env));
    else if (route.provider === "anthropic") p = new AnthropicProvider(key, model);
    else if (route.provider === "openai") p = new OpenAIProvider(key, model);
    else if (route.provider === "openrouter") p = new OpenRouterProvider(key, model);
    else p = new GeminiProvider(key, model ? { quality: [model], cheap: [model] } : { quality: GEMINI_QUALITY, cheap: GEMINI_CHEAP });
    cache.set(id, p);
  }
  return p;
}

/** Thứ tự AI vẽ ảnh đã lưu (trang Cài đặt AI). */
export async function loadImageRouting(): Promise<ImageRoute[]> {
  if (!process.env.DATABASE_URL) return normalizeImageRouting(null);
  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, IMAGE_ROUTING_KEY)).catch(() => []);
  return normalizeImageRouting(row?.value ?? null);
}

/** Một lần thử một tuyến của chuỗi, đủ để ghi thống kê. */
type RouteAttempt = {
  /** Việc AI đang chạy. */
  job: AiJobId;
  /** Tuyến vừa thử. */
  route: Route;
  /** Lượt có kết quả. */
  ok: boolean;
  /** Lượt chạm giới hạn gói. */
  limited: boolean;
  /** Mốc bắt đầu (ms từ epoch). */
  startedAt: number;
  /** Token do CLI trả; null khi không có. */
  usage: CliUsage | null;
  /** Lỗi gốc khi thất bại. */
  error?: unknown;
  /** Yêu cầu riêng tư: không lưu thông điệp lỗi thô. */
  redactMessage?: boolean;
};

/**
 * Gộp nhiều AI theo việc: thử lần lượt theo chuỗi hiệu lực của `job` (bỏ qua AI chưa có key).
 * AI nào lỗi / hết quota / từ chối thì sang AI kế tiếp; tất cả đều hết quota mới báo QuotaExhaustedError để job chờ lượt sau.
 * Không tự chèn route ngoài chuỗi.
 */
class RouterProvider implements RoutedTextProvider {
  readonly name = "router";
  lastModel?: string;

  private async chainFor(job: unknown): Promise<Route[]> {
    if (!isAiJobId(job)) throw new Error(`Thiếu hoặc sai job AI: "${String(job)}" — nơi gọi phải khai một id trong AI_JOBS.`);
    if (jobById(job).kind === "local") throw new Error(`Việc "${job}" chạy engine local, không gọi AI văn bản qua router.`);
    const { routes } = resolveJobChain(job, await loadJobOverrides());
    return routes.filter((route) => canRun(route.provider));
  }

  private async run<T>(req: RoutedTextRequest, call: (p: TextProvider) => Promise<T>): Promise<T> {
    req.signal?.throwIfAborted();
    await loadSecrets();
    const chain = await this.chainFor(req.job);

    if (!chain.length) throw new Error(`Chưa có AI nào dùng được cho việc "${req.job}" — kiểm tra đăng nhập gói (Claude, ChatGPT, Gemini) trên runner.`);
    let quota = 0;
    let last: unknown;
    for (const route of chain) {
      req.signal?.throwIfAborted();
      const p = providerFor(route);
      const startedAt = Date.now();
      try {
        markChapterWriteAiStarted();
        const { result, usage } = await collectCliUsage(() => call(p));

        req.signal?.throwIfAborted();
        this.recordRoute({ job: req.job, route, ok: true, limited: false, startedAt, usage });
        this.lastModel = p.lastModel;
        return result;
      } catch (e) {
        req.signal?.throwIfAborted();
        last = e;
        const limited = e instanceof QuotaExhaustedError;
        const failedUsage = (e as { usage?: CliUsage | null }).usage ?? null;
        this.recordRoute({ job: req.job, route, ok: false, limited, startedAt, usage: failedUsage, error: e, redactMessage: req.sensitivePrompt === true });
        if (limited) quota++;
        console.warn(`⚠ ${route.provider}${route.model ? ` (${route.model})` : ""} lỗi, thử AI kế tiếp:`, req.sensitivePrompt ? "Yêu cầu riêng tư." : String(e).slice(0, 200));
      }
    }
    if (req.sensitivePrompt) {
      const message = `Yêu cầu AI riêng tư cho ${req.job} không thành công.`;
      if (quota === chain.length) throw new QuotaExhaustedError(message);

      throw new Error(message);
    }

    const detail = last instanceof Error ? last.message : String(last);
    if (quota === chain.length) throw new QuotaExhaustedError(`Hết lượt mọi AI cho việc này — chờ lượt sau. (${detail})`);
    throw last instanceof Error ? last : new Error(detail);
  }

  /** Ghi thống kê một tuyến đã thử (không chờ): lượt, lỗi/hết quota, thời gian, token nếu CLI trả. */
  private recordRoute(o: RouteAttempt): void {
    const call = { job: o.job, provider: o.route.provider, model: o.route.model, ok: o.ok, limited: o.limited, durationMs: Date.now() - o.startedAt, usage: o.usage, error: o.error, redactMessage: o.redactMessage };
    recordJobUsage(buildUsageDelta(call), buildCallLogRow(call));
  }

  generateText(req: RoutedTextRequest) {
    return this.run(req, (p) => p.generateText(req));
  }

  generateJson<T>(req: RoutedJsonRequest<T>) {
    return this.run(req, (p) => p.generateJson(req));
  }
}

let router: RouterProvider | undefined;

export function textProvider(): RoutedTextProvider {
  router ??= new RouterProvider();
  return router;
}
