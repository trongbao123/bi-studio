import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { AnthropicProvider } from "./anthropic";
import { GeminiProvider, QuotaExhaustedError } from "./gemini";
import { OpenAIProvider } from "./openai";
import { OpenRouterProvider } from "./openrouter";
import { antigravityBinary, CliProvider, cliReady, type CliKind } from "./cli";
import { accountGeminiRoutes, DEFAULT_MODEL, IMAGE_ROUTING_KEY, normalizeImageRouting, normalizeRouting, PLAN_MODEL, PROVIDERS, ROUTING_KEY, type ImageRoute, type ProviderId, type Route, type Routing } from "./routing";
import type { JsonRequest, TextProvider, TextRequest } from "./types";
import { loadSecrets, saveSecret } from "@/lib/secrets";

export type { TextProvider } from "./types";
export { QuotaExhaustedError } from "./gemini";

const list = (v: string | undefined, d: string) => (v ?? d).split(",").map((m) => m.trim()).filter(Boolean);
/** Model Gemini API hạng "quality" theo thứ tự ưu tiên — vai nào cần model mặc định (vd QC xem video) lấy phần tử đầu, không tự đặt tên model mới. */
export const GEMINI_QUALITY = list(process.env.GEMINI_MODELS, "gemini-3.8-flash,gemini-3.6-flash,gemini-3-flash-preview,gemini-3.5-flash-lite,gemma-4-31b-it");
const GEMINI_CHEAP = list(process.env.GEMINI_CHEAP_MODELS, "gemini-3.1-flash-lite,gemini-3.5-flash-lite,gemma-4-31b-it,gemini-3-flash-preview");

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
    if (cli) p = new CliProvider(cli, key, model, (fresh) => saveSecret(env, fresh));
    else if (route.provider === "anthropic") p = new AnthropicProvider(key, model);
    else if (route.provider === "openai") p = new OpenAIProvider(key, model);
    else if (route.provider === "openrouter") p = new OpenRouterProvider(key, model);
    else p = new GeminiProvider(key, model ? { quality: [model], cheap: [model] } : { quality: GEMINI_QUALITY, cheap: GEMINI_CHEAP });
    cache.set(id, p);
  }
  return p;
}

let routingCache: { at: number; value: Routing } | null = null;

/** Cài đặt định tuyến (lưu trong DB), nhớ 60 giây để không truy vấn mỗi lần gọi AI. */
export async function loadRouting(fresh = false): Promise<Routing> {
  if (!fresh && routingCache && Date.now() - routingCache.at < 60_000) return routingCache.value;
  let raw: unknown = null;
  if (process.env.DATABASE_URL) {
    const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, ROUTING_KEY)).catch(() => []);
    raw = row?.value ?? null;
  }
  routingCache = { at: Date.now(), value: normalizeRouting(raw) };
  return routingCache.value;
}

/** Thứ tự AI vẽ ảnh đã lưu (trang Cài đặt AI). */
export async function loadImageRouting(): Promise<ImageRoute[]> {
  if (!process.env.DATABASE_URL) return normalizeImageRouting(null);
  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, IMAGE_ROUTING_KEY)).catch(() => []);
  return normalizeImageRouting(row?.value ?? null);
}

/**
 * Gộp nhiều AI theo việc: thử lần lượt theo thứ tự trong cài đặt (bỏ qua AI chưa có key).
 * AI nào lỗi / hết quota / từ chối thì sang AI kế tiếp; tất cả đều hết quota mới báo QuotaExhaustedError để job chờ lượt sau.
 */
class RouterProvider implements TextProvider {
  readonly name = "router";
  lastModel?: string;

  private async chainFor(req: TextRequest): Promise<Route[]> {
    const task = req.task ?? (req.tier === "cheap" ? "summary" : "story");
    const configured = req.routes?.length ? req.routes : (await loadRouting())[task];
    return accountGeminiRoutes(configured).filter((route) => canRun(route.provider));
  }

  private async run<T>(req: TextRequest, call: (p: TextProvider) => Promise<T>): Promise<T> {
    await loadSecrets();
    const chain = await this.chainFor(req);
    if (!chain.length) throw new Error("Chưa có AI nào dùng được — thêm ít nhất một API key (Gemini, Claude hoặc ChatGPT).");
    let quota = 0;
    let last: unknown;
    let attempts = 0;
    let attemptedCodex = false;
    while (chain.length) {
      const route = chain.shift()!;
      attempts++;
      if (route.provider === "codex-cli") attemptedCodex = true;
      const p = providerFor(route);
      try {
        const out = await call(p);
        this.lastModel = p.lastModel;
        return out;
      } catch (e) {
        last = e;
        if (e instanceof QuotaExhaustedError) {
          quota++;
          if (route.provider === "claude-cli" && !attemptedCodex && canRun("codex-cli")) {
            const index = chain.findIndex(candidate => candidate.provider === "codex-cli");
            const backup: Route = index < 0
              ? { provider: "codex-cli", model: PLAN_MODEL.codex }
              : chain.splice(index, 1)[0];
            chain.unshift(backup);
          }
        }
        console.warn(`⚠ ${route.provider}${route.model ? ` (${route.model})` : ""} lỗi, thử AI kế tiếp:`, e instanceof Error ? e.message.slice(0, 200) : e);
      }
    }
    const detail = last instanceof Error ? last.message : String(last);
    if (quota === attempts) throw new QuotaExhaustedError(`Hết lượt mọi AI cho việc này — chờ lượt sau. (${detail})`);
    throw last instanceof Error ? last : new Error(detail);
  }

  generateText(req: TextRequest) {
    return this.run(req, (p) => p.generateText(req));
  }

  generateJson<T>(req: JsonRequest<T>) {
    return this.run(req, (p) => p.generateJson(req));
  }
}

let router: RouterProvider | undefined;

export function textProvider(): TextProvider {
  router ??= new RouterProvider();
  return router;
}
