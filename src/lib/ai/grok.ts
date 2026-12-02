// Grok Imagine qua gói SuperGrok / X Premium+ (OAuth của xAI, không cần API key) — cùng kiểu Codex dùng gói ChatGPT Plus.
// Token lấy trên máy bằng `python -m grokcli login`, dán nguyên file ~/.config/grokcli/auth.json vào secret GROK_AUTH_JSON.
import { waitForStudioAi } from "@/lib/ai/studio-pause";
import { QuotaExhaustedError } from "./gemini";

const TOKEN_ENDPOINT = "https://auth.x.ai/oauth2/token";
const API_BASE = "https://api.x.ai/v1";
/** client_id công khai của luồng OAuth "grok-cli" mà token được cấp (refresh phải dùng đúng client này). */
const CLIENT_ID = "b1a00492-073a-47ea-816f-4c329264a828";
/** Làm mới trước hạn ngần này để token không hết giữa lúc đang vẽ. */
const REFRESH_SKEW_MS = 300_000;
const TOKEN_TIMEOUT_MS = 30_000;
const IMAGE_TIMEOUT_MS = 300_000;
const CHAT_TIMEOUT_MS = 60_000;
const MS_PER_SECOND = 1000;
const HTTP_FORBIDDEN = 403;
const HTTP_TOO_MANY_REQUESTS = 429;

/** Phần của auth.json (grokcli) mà pipeline dùng; các trường khác giữ nguyên khi ghi lại. */
export type GrokAuth = {
  tokens: { access_token: string; refresh_token: string; expires_in?: number; [k: string]: unknown };
  last_refresh?: string;
  [k: string]: unknown;
};

/** Grok từ chối vì kiểm duyệt nội dung — sửa prompt là vẽ được, khác hết lượt. */
export class GrokContentFilteredError extends Error {}

/** Đọc GROK_AUTH_JSON (nguyên file auth.json của grokcli); thiếu token thì ném lỗi kèm cách đăng nhập lại. */
export function parseGrokAuth(json: string): GrokAuth {
  const auth = JSON.parse(json) as GrokAuth;
  if (!auth?.tokens?.access_token || !auth.tokens.refresh_token) throw new Error("GROK_AUTH_JSON thiếu access_token/refresh_token — đăng nhập lại bằng grokcli login");
  return auth;
}

/** Token sắp hết hạn (hoặc không biết hạn) → cần làm mới trước khi gọi. */
export function grokNeedsRefresh(auth: GrokAuth, now = Date.now()): boolean {
  const at = Date.parse(auth.last_refresh ?? "");
  const life = auth.tokens.expires_in;
  if (!Number.isFinite(at) || typeof life !== "number") return true;
  return at + life * MS_PER_SECOND - REFRESH_SKEW_MS <= now;
}

/** Đổi refresh token lấy access token mới. xAI có thể không trả refresh_token mới → giữ cái cũ. */
export async function refreshGrokAuth(auth: GrokAuth, now = new Date()): Promise<GrokAuth> {
  const tokenResponse = await fetch(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({ grant_type: "refresh_token", client_id: CLIENT_ID, refresh_token: auth.tokens.refresh_token }),
    signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
  });
  const body = (await tokenResponse.json().catch(() => ({}))) as Record<string, unknown>;
  if (!tokenResponse.ok || typeof body.access_token !== "string") {
    throw new Error(`Grok làm mới token lỗi (${tokenResponse.status}): ${String(body.error_description ?? body.error ?? "không có access_token")} — đăng nhập lại bằng grokcli login`);
  }
  return {
    ...auth,
    tokens: { ...auth.tokens, ...body, refresh_token: typeof body.refresh_token === "string" && body.refresh_token ? body.refresh_token : auth.tokens.refresh_token } as GrokAuth["tokens"],
    last_refresh: now.toISOString(),
  };
}

/** Đầu vào của grokImage: `aspect` như "16:9"; `onRefresh` nhận auth JSON mới sau khi làm mới token để lưu lại. */
export type GrokImageRequest = { authJson: string; prompt: string; aspect: string; model: string; onRefresh: (fresh: string) => Promise<void> };

/**
 * Vẽ một ảnh bằng Grok Imagine, trả bytes ảnh. Hết lượt tuần của gói → QuotaExhaustedError (sang AI vẽ kế tiếp);
 * bị kiểm duyệt → GrokContentFilteredError. Token được làm mới khi cần, bản mới báo qua `onRefresh` để lưu lại.
 */
export async function grokImage(o: GrokImageRequest): Promise<Buffer> {
  let auth = parseGrokAuth(o.authJson);
  if (grokNeedsRefresh(auth)) {
    auth = await refreshGrokAuth(auth);
    await o.onRefresh(JSON.stringify(auth));
  }
  await waitForStudioAi();
  const imageResponse = await fetch(`${API_BASE}/images/generations`, {
    method: "POST",
    headers: { Authorization: `Bearer ${auth.tokens.access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: o.model, prompt: o.prompt, n: 1, aspect_ratio: o.aspect, resolution: "2k", quality: "medium", response_format: "b64_json" }),
    signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS),
  });
  const body = (await imageResponse.json().catch(() => ({}))) as { data?: { b64_json?: string; base64?: string; url?: string }[]; error?: unknown; code?: unknown };
  const detail = JSON.stringify(body.error ?? body.code ?? body).slice(0, 300);
  if (imageResponse.status === HTTP_TOO_MANY_REQUESTS || (imageResponse.status === HTTP_FORBIDDEN && /quota|limit|credit|entitle/i.test(detail))) throw new QuotaExhaustedError(`Grok hết lượt vẽ: ${detail}`);
  if (/content.?(filter|moderat|policy)|safety/i.test(detail) && !imageResponse.ok) throw new GrokContentFilteredError(`Grok chặn kiểm duyệt: ${detail}`);
  if (!imageResponse.ok) throw new Error(`Grok vẽ ảnh lỗi (${imageResponse.status}): ${detail}`);
  const generated = body.data?.[0];
  const b64 = generated?.b64_json ?? generated?.base64;
  if (b64) return Buffer.from(b64, "base64");
  if (generated?.url) {
    const img = await fetch(generated.url, { signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS) });
    if (img.ok) return Buffer.from(await img.arrayBuffer());
  }
  throw new Error("Grok không trả ảnh");
}

/** Đầu vào của `grokChat`: `system`/`prompt` ghép vào `input` của Responses API, có bật tìm kiếm web/X. */
export type GrokChatRequest = { authJson: string; system: string; prompt: string; model: string; onRefresh: (fresh: string) => Promise<void> };

/** Khối nội dung trả về trong `output[].content[]` của Responses API — chỉ đọc phần `output_text`. */
type GrokResponseContent = { type?: string; text?: string };
type GrokResponseItem = { type?: string; content?: GrokResponseContent[] };
type GrokResponsesBody = { output_text?: string; output?: GrokResponseItem[]; error?: unknown };

/** Đọc văn bản trả lời từ Responses API: ưu tiên `output_text` gộp sẵn, không có thì lần theo `output[].content[].text`. */
function grokResponseText(body: GrokResponsesBody): string | null {
  if (typeof body.output_text === "string" && body.output_text) return body.output_text;
  for (const item of body.output ?? []) {
    for (const block of item.content ?? []) {
      if (typeof block.text === "string" && block.text) return block.text;
    }
  }
  return null;
}

/**
 * Chat với Grok có tìm kiếm web/X (Responses API, tool `web_search`) — dùng cho Research tóm lý do outlier/đề
 * xuất đề tài (spec §9). Hết lượt gói → `QuotaExhaustedError` (nơi gọi tự quyết lùi sang AI dự phòng); lỗi khác
 * ném thẳng. Token được làm mới khi cần, bản mới báo qua `onRefresh` để lưu lại (giống `grokImage`).
 */
export async function grokChat(o: GrokChatRequest): Promise<string> {
  let auth = parseGrokAuth(o.authJson);
  if (grokNeedsRefresh(auth)) {
    auth = await refreshGrokAuth(auth);
    await o.onRefresh(JSON.stringify(auth));
  }
  await waitForStudioAi();
  const chatResponse = await fetch(`${API_BASE}/responses`, {
    method: "POST",
    headers: { Authorization: `Bearer ${auth.tokens.access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: o.model,
      input: [
        { role: "system", content: o.system },
        { role: "user", content: o.prompt },
      ],
      tools: [{ type: "web_search" }],
    }),
    signal: AbortSignal.timeout(CHAT_TIMEOUT_MS),
  });
  const body = (await chatResponse.json().catch(() => ({}))) as GrokResponsesBody;
  const detail = JSON.stringify(body.error ?? body).slice(0, 300);
  if (chatResponse.status === HTTP_TOO_MANY_REQUESTS || (chatResponse.status === HTTP_FORBIDDEN && /quota|limit|credit|entitle/i.test(detail))) {
    throw new QuotaExhaustedError(`Grok hết lượt chat: ${detail}`);
  }
  if (!chatResponse.ok) throw new Error(`Grok chat lỗi (${chatResponse.status}): ${detail}`);
  const text = grokResponseText(body);
  if (!text) throw new Error("Grok chat không trả nội dung");
  return text;
}
