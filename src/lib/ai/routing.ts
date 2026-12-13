/** Định tuyến AI theo việc — thuần, dùng được cả ở server lẫn trang cài đặt. */

export type AiTask = "story" | "summary" | "meta" | "scenes";
/** API (trả theo lượng dùng) và CLI đăng nhập bằng gói Pro/Plus (không tốn credit API, chỉ chạy trên GitHub Actions). */
export type ProviderId = "anthropic" | "openai" | "gemini" | "claude-cli" | "codex-cli" | "gemini-cli" | "openrouter";
/** `model` rỗng = model mặc định của nhà cung cấp (Gemini: danh sách dự phòng trong env; CLI: model mặc định của gói). */
export type Route = { provider: ProviderId; model: string };
export type Routing = Record<AiTask, Route[]>;

export const TASKS: { id: AiTask; label: string; note: string }[] = [
  { id: "story", label: "Viết truyện", note: "Story bible và dàn ý. Bản thảo chương dùng cấu hình vai Writer." },
  { id: "summary", label: "Tóm tắt chương", note: "Việc nhẹ — Gemini CLI qua gói Google" },
  { id: "meta", label: "Tiêu đề / mô tả YouTube", note: "Ngắn nhưng quyết định lượt bấm — ChatGPT / Claude" },
  { id: "scenes", label: "Prompt ảnh", note: "Prompt tiếng Anh nhiều cảnh — Gemini CLI" },
];

export type ProviderInfo = { id: ProviderId; label: string; env: string; models: string[]; brand: "claude" | "openai" | "gemini"; cli?: string; note?: string };

export const PROVIDERS: ProviderInfo[] = [
  { id: "claude-cli", label: "Claude (gói Pro)", env: "CLAUDE_CODE_OAUTH_TOKEN", models: ["haiku", "sonnet", "opus"], brand: "claude", cli: "claude" },
  { id: "codex-cli", label: "ChatGPT (gói Plus)", env: "CODEX_TEXT_AUTH_JSON", models: ["gpt-6-luna", "gpt-6.1-sol", "gpt-6-astra"], brand: "openai", cli: "codex" },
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

/** An empty route list asks RouterProvider to use the default chain, which may include metered APIs. */
export function noChargeRoutes(routes: readonly Route[]): Route[] {
  const allowed = routes.filter(({ provider, model }) =>
    isCli(provider) || (provider === "openrouter" && (model || DEFAULT_MODEL.openrouter).endsWith(":free"))
  );
  if (!allowed.length) throw new Error("Vai AI chưa có tuyến CLI theo gói hoặc model miễn phí.");
  return allowed;
}

const ALL = PROVIDERS.map((p) => p.id);
const r = (provider: ProviderId, model = ""): Route => ({ provider, model });

/** Model rẻ nhất của từng gói — mặc định dùng cho mọi việc để đỡ hết lượt gói (người dùng chọn). */
export const PLAN_MODEL = { claude: "haiku", codex: "gpt-6-luna" } as const;

export function defaultRouting(): Routing {
  const claude = r("claude-cli", PLAN_MODEL.claude);
  const codex = r("codex-cli", PLAN_MODEL.codex);
  return {
    // Viết chương bằng Haiku của gói (rẻ hạn mức nhất); Sonnet chỉ dự phòng khi Haiku lỗi.
    // OpenRouter (Gemma free) ngay sau 2 route Claude: dự phòng khi hết lượt gói Pro, trước khi đụng ChatGPT/API trả phí.
    story: [claude, r("claude-cli", "sonnet"), r("openrouter"), codex, r("anthropic", "claude-opus-5-5"), r("openai", "gpt-5"), r("gemini-cli")],
    meta: [codex, claude, r("anthropic", "claude-sonnet-5-5"), r("openai", "gpt-5"), r("gemini-cli")],
    summary: [r("gemini-cli"), codex, claude, r("openai", "gpt-5-nano"), r("anthropic", "claude-haiku-5-5")],
    scenes: [r("gemini-cli"), codex, claude, r("openai", "gpt-5-mini"), r("anthropic", "claude-haiku-5-5")],
  };
}

/** Saved Gemini text API routes are migrated to the account CLI, preserving route priority. */
export function accountGeminiRoutes(routes: Route[]): Route[] {
  return normalizeRouteList(routes.map((route) => route.provider === "gemini" ? { ...route, provider: "gemini-cli" } : route));
}

/** Đưa một AI lên đầu chuỗi của một việc (đổi nhanh trên màn flow); bỏ bản trùng, giữ các AI còn lại làm dự phòng. */
export function promote(routing: Routing, task: AiTask, route: Route): Routing {
  const same = (x: Route) => x.provider === route.provider && x.model === route.model;
  return { ...routing, [task]: [route, ...routing[task].filter((x) => !same(x))].slice(0, MAX_ROUTES) };
}

const MAX_ROUTES = 8;

/**
 * Lọc một danh sách route thô (từ JSON đã lưu): bỏ route không thuộc `ProviderId` đang hỗ trợ,
 * cắt `model` về 80 ký tự, giữ tối đa `MAX_ROUTES` route. Dùng chung cho `normalizeRouting`
 * và ghi đè theo vai (`src/lib/crew/overrides.ts`) để không có 2 bản lọc route lệch nhau.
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

/** Lọc cấu hình đã lưu: bỏ dòng sai, việc nào trống thì về mặc định. */
export function normalizeRouting(raw: unknown): Routing {
  const def = defaultRouting();
  const src = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  return Object.fromEntries(
    TASKS.map(({ id }) => {
      const routes = normalizeRouteList(src[id]);
      return [id, routes.length ? routes : def[id]];
    }),
  ) as Routing;
}

export const ROUTING_KEY = "ai_routing";

// ── Vẽ ảnh

export type ImageProviderId = "codex" | "grok" | "cloudflare" | "deepinfra" | "gemini" | "openai";
export type ImageRoute = { provider: ImageProviderId; model: string };

export const IMAGE_PROVIDERS: { id: ImageProviderId; label: string; env: string; models: string[]; note: string }[] = [
  { id: "codex", label: "ChatGPT gói Pro (Codex vẽ)", env: "CODEX_AUTH_JSON", models: ["gpt-image (gói)"], note: "đẹp nhất, không tốn tiền — dùng lượt vẽ của gói Pro, ~3–6 phút/ảnh" },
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
];

export const DEFAULT_IMAGE_MODEL: Record<ImageProviderId, string> = {
  codex: "gpt-image (gói)",
  grok: "grok-imagine-image-2.0",
  cloudflare: "@cf/black-forest-labs/flux-1-schnell",
  deepinfra: "black-forest-labs/FLUX-1-schnell",
  gemini: "gemini-nano-banana-2.1",
  openai: "gpt-image-2",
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
