/** Định tuyến AI theo việc — thuần, dùng được cả ở server lẫn trang cài đặt. */
import { WEB_IMAGE_MODEL, WEB_IMAGE_PROVIDER } from "@/lib/web-artist/constants/web-artist.constant";

/** API (trả theo lượng dùng) và CLI đăng nhập bằng gói Pro/Plus (không tốn credit API, chỉ chạy trên GitHub Actions). */
export type ProviderId = "anthropic" | "openai" | "gemini" | "claude-cli" | "codex-cli" | "gemini-cli" | "openrouter";
/** `model` rỗng = model mặc định của nhà cung cấp (Gemini: danh sách dự phòng trong env; CLI: model mặc định của gói). */
export type Route = { provider: ProviderId; model: string };

export type ProviderInfo = { id: ProviderId; label: string; env: string; models: string[]; brand: "claude" | "openai" | "gemini"; cli?: string; note?: string };

export const PROVIDERS: ProviderInfo[] = [
  { id: "claude-cli", label: "Claude (gói Pro)", env: "CLAUDE_CODE_OAUTH_TOKEN", models: ["haiku", "sonnet", "opus"], brand: "claude", cli: "claude" },
  { id: "codex-cli", label: "ChatGPT (gói Plus)", env: "CODEX_TEXT_AUTH_JSON", models: ["gpt-6-luna", "gpt-6.1-sol", "gpt-6-astra", "gpt-6.2-astra"], brand: "openai", cli: "codex" },
  {
    id: "gemini-cli",
    label: "Gemini (gói Google)",
    env: "GEMINI_OAUTH_CREDS",
    models: [],
    brand: "gemini",
    cli: "gemini",
    note: "Tài khoản cá nhân chạy qua Antigravity CLI đã đăng nhập trên runner.",
  },
  { id: "anthropic", label: "Claude API", env: "ANTHROPIC_API_KEY", models: ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5", "claude-fable-5-1"], brand: "claude" },
  { id: "openai", label: "ChatGPT API", env: "OPENAI_API_KEY", models: ["gpt-5", "gpt-5-mini", "gpt-5-nano"], brand: "openai" },
  { id: "gemini", label: "Gemini API", env: "GEMINI_API_KEY", models: ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.1-flash-lite"], brand: "gemini" },
  {
    id: "openrouter",
    label: "OpenRouter (Gemma free)",
    env: "OPENROUTER_API_KEY",
    models: ["google/gemma-4-31b-it:free"],
    brand: "gemini",
    note: "Model free: 20 lượt/phút, 50 lượt/ngày (nạp ≥10 USD thì 1000 lượt/ngày), reset 00:00 UTC.",
  },
];

export const DEFAULT_MODEL: Record<ProviderId, string> = {
  anthropic: "claude-opus-5-5",
  openai: "gpt-5",
  gemini: "",
  "claude-cli": "",
  "codex-cli": "",
  "gemini-cli": "",
  openrouter: "google/gemma-4-31b-it:free",
};

export const isCli = (p: ProviderId) => Boolean(PROVIDERS.find((x) => x.id === p)?.cli);

const METERED_PROVIDERS: ReadonlySet<ProviderId> = new Set(["anthropic", "openai", "gemini", "openrouter"]);

/** Nhà cung cấp tính tiền theo lượng dùng (API, OpenRouter) — bị loại khỏi mọi chuỗi AI theo việc. */
export const isMeteredProvider = (provider: ProviderId) => METERED_PROVIDERS.has(provider);

const ALL = PROVIDERS.map((p) => p.id);
/** Saved Gemini text API routes are migrated to the account CLI, preserving route priority. */
export function accountGeminiRoutes(routes: Route[]): Route[] {
  return normalizeRouteList(routes.map((route) => route.provider === "gemini" ? { ...route, provider: "gemini-cli" } : route));
}

const MAX_ROUTES = 8;

/**
 * Lọc một danh sách route thô (từ JSON đã lưu): bỏ route không thuộc `ProviderId` đang hỗ trợ,
 * cắt `model` về 80 ký tự, giữ tối đa `MAX_ROUTES` route. Dùng chung cho ghi đè chuỗi theo việc
 * (`job-routing.ts`) và server action lưu từ web để không có 2 bản lọc route lệch nhau.
 */
export function normalizeRouteList(raw: unknown): Route[] {
  const rawRoutes = Array.isArray(raw) ? raw : [];
  const routes = rawRoutes.flatMap((r) => {
    const x = r as Partial<Route>;
    return x && ALL.includes(x.provider as ProviderId)
      ? [{ provider: x.provider as ProviderId, model: typeof x.model === "string" ? x.model.trim().slice(0, 80) : "" }]
      : [];
  });
  return routes.slice(0, MAX_ROUTES);
}

// ── Vẽ ảnh

/** Id các AI vẽ ảnh trong cài đặt (lưu trong DB nên giữ dạng chuỗi). */
// clean-scan-allow: id đã lưu trong DB và dùng khắp repo, đổi sang enum là đổi dữ liệu
export type ImageProviderId = "codex" | "grok" | "cloudflare" | "deepinfra" | "gemini" | "openai" | typeof WEB_IMAGE_PROVIDER;
export type ImageRoute = { provider: ImageProviderId; model: string };

export const IMAGE_PROVIDERS: { id: ImageProviderId; label: string; env: string; models: string[]; note: string }[] = [
  { id: "codex", label: "ChatGPT gói Pro (Codex vẽ)", env: "CODEX_AUTH_JSON", models: ["gpt-image (gói)"], note: "đẹp nhất, không tốn tiền — dùng lượt vẽ của gói Pro (hết lượt thì acc Plus vẽ bù, có trần ảnh/ngày), ~3–6 phút/ảnh" },
  {
    id: "grok",
    label: "Grok gói SuperGrok (Imagine)",
    env: "GROK_AUTH_JSON",
    models: ["grok-imagine-image-2.0", "grok-imagine-image-quality", "grok-imagine-image"],
    note: "không tốn tiền — dùng lượt tuần của gói SuperGrok/X Premium+, ~1–2 phút/ảnh; kênh lịch sử vẽ bằng Grok trước",
  },
  { id: "cloudflare", label: "Cloudflare FLUX", env: "CLOUDFLARE_API_TOKEN", models: ["@cf/black-forest-labs/flux-1-schnell"], note: "free ~1 video/ngày" },
  {
    id: "deepinfra",
    label: "DeepInfra FLUX",
    env: "DEEPINFRA_API_KEY",
    models: ["black-forest-labs/FLUX-1-schnell", "black-forest-labs/FLUX-1-dev"],
    note: "~0,002 USD/ảnh — tự dùng khi Cloudflare hết quota",
  },
  { id: "gemini", label: "Gemini (Nano Banana)", env: "GEMINI_API_KEY", models: ["gemini-nano-banana-2.1", "gemini-3.1-flash-lite-image", "gemini-3-pro-image"], note: "trả phí theo ảnh" },
  { id: "openai", label: "ChatGPT (GPT Image)", env: "OPENAI_API_KEY", models: ["gpt-image-2"], note: "trả phí theo ảnh" },
  {
    id: WEB_IMAGE_PROVIDER,
    label: "Vẽ trên trình duyệt (ChatGPT)",
    env: "",
    models: [WEB_IMAGE_MODEL],
    note: "extension BI Studio Web trên Chrome đã đăng nhập chatgpt.com vẽ; render chờ đủ ảnh rồi tự dựng tiếp",
  },
];

export const DEFAULT_IMAGE_MODEL: Record<ImageProviderId, string> = {
  codex: "gpt-image (gói)",
  grok: "grok-imagine-image-2.0",
  cloudflare: "@cf/black-forest-labs/flux-1-schnell",
  deepinfra: "black-forest-labs/FLUX-1-schnell",
  gemini: "gemini-nano-banana-2.1",
  openai: "gpt-image-2",
  [WEB_IMAGE_PROVIDER]: WEB_IMAGE_MODEL,
};

/** Mặc định chỉ Cloudflare free (hết quota thì video chờ hôm sau) — AI vẽ trả phí do người dùng tự thêm. */
export function defaultImageRouting(): ImageRoute[] {
  return [{ provider: "cloudflare", model: "" }];
}

export function normalizeImageRouting(raw: unknown): ImageRoute[] {
  const ids = IMAGE_PROVIDERS.map((p) => p.id);
  const list = Array.isArray(raw) ? raw : [];
  const routes = list.flatMap((r) => {
    const x = r as Partial<ImageRoute>;
    return x && ids.includes(x.provider as ImageProviderId)
      ? [{ provider: x.provider as ImageProviderId, model: typeof x.model === "string" ? x.model.trim().slice(0, 80) : "" }]
      : [];
  });
  return routes.length ? routes.slice(0, 6) : defaultImageRouting();
}

export const IMAGE_ROUTING_KEY = "image_routing";
