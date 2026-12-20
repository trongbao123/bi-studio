import { waitForStudioAi } from "@/lib/ai/studio-pause";
import { studioAiFetch } from "@/lib/ai/studio-fetch";
import { readFile, rm, writeFile } from "node:fs/promises";
import { eq } from "drizzle-orm";
import OpenAI from "openai";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { QuotaExhaustedError } from "@/lib/ai";
import { cliReady, codexImage } from "@/lib/ai/cli";
import { GrokContentFilteredError, grokImage } from "@/lib/ai/grok";
import { saveGrokAuthRefresh, withGrokAuth } from "@/lib/ai/grok-auth";
import { saveSecret } from "@/lib/secrets";
import { codexNeedsRefresh, withCodexAccountAuth } from "@/lib/ai/codex-lease";
import { CLOUDFLARE_IMAGE_PROVIDER, CODEX_CLI_KIND, CODEX_IMAGE_PROVIDER, type CodexAccount } from "@/lib/constants/codex-account.constant";
import { drawOnCodexAccounts, hasCodexAccount } from "./codex-draw-accounts";
import { artStyle } from "./prompts";
import { recordUsage } from "@/lib/ai/usage";
import { DEFAULT_IMAGE_MODEL, IMAGE_PROVIDERS, IMAGE_ROUTING_KEY, normalizeImageRouting, type ImageProviderId, type ImageRoute } from "@/lib/ai/routing";
import { PipelinePromptKey } from "@/lib/prompts/enums/PipelinePromptKey.enum";
import { promptText } from "@/lib/prompts/store";
import { WEB_ARTIST_IMMEDIATE_DRAW_MESSAGE, WEB_IMAGE_PROVIDER } from "@/lib/web-artist/constants/web-artist.constant";
import { WebArtistPendingError, isValidImageBytes } from "@/lib/web-artist/web-artist";
import { isWebArtistGathering, routesForImmediateDraw } from "./web-artist-context";

/** Pollinations free không key: 1 ảnh / 45 giây / IP → xếp hàng tuần tự. Chỉ dùng khi không cấu hình Cloudflare. */
const GAP_MS = process.env.POLLINATIONS_TOKEN ? 0 : 46_000;
let queue: Promise<unknown> = Promise.resolve();
let lastAt = 0;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const CF_MODEL = process.env.CF_IMAGE_MODEL ?? DEFAULT_IMAGE_MODEL.cloudflare;
const cfUrl = (model = CF_MODEL) => `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/run/${model}`;
const hasCloudflare = () => Boolean(process.env.CLOUDFLARE_API_TOKEN && process.env.CLOUDFLARE_ACCOUNT_ID);
const cfHeaders = () => ({ Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`, "Content-Type": "application/json" });
const isDaily = (s: string) => /daily free allocation|neurons/i.test(s);

/** Còn quota ảnh Cloudflare không — hỏi thẳng bằng 1 ảnh 1 bước (rất ít neuron). Quota reset không đúng nửa đêm nên không đoán theo giờ. */
export async function cloudflareReady() {
  if (!hasCloudflare()) return true;
  await waitForStudioAi();
  const res = await fetch(cfUrl(), {
    method: "POST",
    headers: cfHeaders(),
    body: JSON.stringify({ prompt: "a dot", steps: 1 }),
    signal: AbortSignal.timeout(60_000),
  }).catch(() => null);
  return !(res?.status === 429 && isDaily(await res.text()));
}

/** File ảnh hợp lệ (JPEG/PNG/WebP, > 10KB) — chặn file lỗi/HTML bị lưu nhầm làm hỏng ffmpeg ở lần sau. */
async function validImage(file: string) {
  const buf = await readFile(file).catch(() => null);

  return buf !== null && isValidImageBytes(buf);
}

async function saveImage(file: string, buf: Buffer) {
  await writeFile(file, buf);
  if (!(await validImage(file))) {
    await rm(file, { force: true });
    throw new Error("ảnh trả về không hợp lệ");
  }
}

/**
 * `refs`: ảnh tham chiếu nhân vật — chỉ Codex dùng (AI vẽ khác bỏ qua).
 * `prefer`: AI vẽ thử TRƯỚC cho ảnh này nếu đang có (vd kênh lịch sử: Grok), các AI còn lại giữ thứ tự cài đặt làm dự phòng.
 */
type DrawOpts = { width: number; height: number; seed: number; refs?: string[]; prefer?: ImageProviderId };

/**
 * Đưa AI vẽ `prefer` lên đầu; chưa có trong danh sách mà đã có key thì thêm vào đầu (kênh lịch sử giữ Grok khi cài đặt chỉ có web).
 * @param list - danh sách theo cài đặt
 * @param prefer - AI vẽ ưu tiên của ảnh này
 * @returns danh sách đã sắp
 */
export function preferRoute(list: ImageRoute[], prefer: ImageProviderId | undefined): ImageRoute[] {
  const first = list.find((r) => r.provider === prefer);
  if (first) return [first, ...list.filter((r) => r !== first)];
  if (prefer && hasKey(prefer)) return [{ provider: prefer, model: "" }, ...list];

  return list;
}

/** Có key cho AI vẽ này không (Cloudflare không token thì vẫn chạy bằng Pollinations; Codex cần Pro hoặc Plus + CLI). */
const hasKey = (p: ImageProviderId) => {
  if (p === CLOUDFLARE_IMAGE_PROVIDER || p === WEB_IMAGE_PROVIDER) return true;

  if (p === CODEX_IMAGE_PROVIDER) {
    const codexReady = hasCodexAccount() && cliReady(CODEX_CLI_KIND);

    return codexReady;
  }

  const providerEnv = IMAGE_PROVIDERS.find((x) => x.id === p)!.env;

  return Boolean(process.env[providerEnv]);
};

let routes: ImageRoute[] | null = null;

/** Thứ tự AI vẽ ảnh (trang Cài đặt AI) — đọc một lần mỗi job để cả video dùng cùng một bộ AI. */
export async function imageRouting(): Promise<ImageRoute[]> {
  if (routes) return routes;
  let raw: unknown = null;
  if (process.env.DATABASE_URL) {
    const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, IMAGE_ROUTING_KEY)).catch(() => []);
    raw = row?.value ?? null;
  }
  // FLUX (Cloudflare/DeepInfra) vẽ xấu so với GPT → bỏ hẳn: GPT hết lượt thì video chờ lượt sau. IMAGE_ALLOW_FLUX=1 để bật lại.
  const allowFlux = process.env.IMAGE_ALLOW_FLUX === "1";
  const isFlux = (p: ImageProviderId) => p === "cloudflare" || p === "deepinfra";
  const list = normalizeImageRouting(raw).filter((r) => hasKey(r.provider) && (allowFlux || !isFlux(r.provider)));
  // Grok KHÔNG tự chèn (8/12/2026 chủ kênh chốt: chỉ Codex Pro vẽ, hết lượt thì video chờ). Muốn dùng: xếp Grok trong Cài đặt AI.
  // Có key DeepInfra mà chưa xếp vào danh sách → tự thêm cuối làm dự phòng (Cloudflare free hết quota thì vẽ tiếp, khỏi chờ 7h sáng).
  if (allowFlux && hasKey("deepinfra") && !list.some((r) => r.provider === "deepinfra")) list.push({ provider: "deepinfra", model: "" });
  routes = list.length ? list : [{ provider: allowFlux ? "cloudflare" : WEB_IMAGE_PROVIDER, model: "" }];
  return routes;
}

/**
 * Còn vẽ được không trước khi render: có AI vẽ trả phí trong danh sách thì luôn được;
 * chỉ có Cloudflare thì hỏi quota (hết thì chờ, không ra video ảnh mờ).
 */
export async function imagesReady() {
  const list = await imageRouting();
  return list.some((r) => r.provider !== "cloudflare") || (await cloudflareReady());
}

/**
 * Vẽ 1 ảnh: thử lần lượt các AI vẽ theo cài đặt. AI nào hết quota/lỗi thì sang AI sau;
 * tất cả hết quota → QuotaExhaustedError để video chờ lượt sau (ảnh đã vẽ được cache).
 * Không chèn ảnh Pollinations free xấu khi đã có Cloudflare.
 */
/** Trả tên model đã vẽ (undefined nếu ảnh có sẵn trong cache) — để màn flow / trang Hạn mức biết AI nào vẽ. */
export function drawImage(prompt: string, outFile: string, opts: DrawOpts): Promise<string | undefined> {
  // Nhiều cảnh dùng chung 1 ảnh và chạy song song → chỉ vẽ 1 lần (Codex mất vài phút/ảnh, vẽ trùng là phí lượt gói).
  let job = inflight.get(outFile);
  if (!job) {
    job = drawOnce(prompt, outFile, opts).finally(() => inflight.delete(outFile));
    inflight.set(outFile, job);
  }
  return job;
}

/** OpenAI chặn prompt vì kiểm duyệt (bạo lực, máu me…) — khác hết lượt: sửa prompt là vẽ được. */
/** Codex đôi khi trả lời "image generation tool isn't available" dù cờ vẽ đã bật — chập chờn từng lượt, vẽ lại thường được. */
export const isCodexToolMissing = (e: unknown) => /image generation tool isn.t available|can.t generate the image in this turn/i.test(e instanceof Error ? e.message : String(e));
const TOOL_MISSING_RETRIES = 2;
const TOOL_MISSING_WAIT_MS = 20_000;

export const isModerationBlock = (e: unknown) => /moderation_blocked|safety_violations|content_policy/i.test(e instanceof Error ? e.message : String(e));

/** Từ ngữ hay làm prompt cảnh đánh nhau bị chặn — bỏ đi, giữ không khí căng thẳng mà không máu me. */
const GRAPHIC = /\b(blood(y|ied|stained|-soaked)?|gore|gory|wounds?|wounded|bleeding|corpses?|dead bod(y|ies)|severed|dismember\w*|decapitat\w*|impal\w*|stab(bed|bing|s)?|slit|gash(es)?|mutilat\w*|carnage|massacre|torture\w*|suicid\w*|self-harm|kill(s|ed|ing)?|murder\w*|guts|entrails|skulls?|bones? (piercing|breaking)|broken bones?|crushed skull)\b/gi;

/** Cảnh nền an toàn tuyệt đối (không người, không hành động) khi cả prompt gốc lẫn bản dịu đều bị chặn kiểm duyệt. */
export const safeScene = (): string => promptText(PipelinePromptKey.ImageSafeScene, { artStyle: artStyle() });

/** Bản prompt "dịu" để vẽ lại khi bị chặn kiểm duyệt: bỏ từ máu me, thêm ràng buộc an toàn, giữ bố cục và cảm xúc. */
export function softenPrompt(prompt: string) {
  const clean = prompt.replace(GRAPHIC, "").replace(/\s+([,.;])/g, "$1").replace(/,\s*,+/g, ",").replace(/\s{2,}/g, " ").trim();
  return promptText(PipelinePromptKey.ImageSoftenPrompt, { clean });
}

export { codexNeedsRefresh };

/** Đầu vào vẽ một ảnh bằng một acc Codex cụ thể. */
type CodexDrawRequest = {
  /** Acc Codex vẽ ảnh này. */
  account: CodexAccount;
  /** Prompt ảnh. */
  prompt: string;
  /** File ảnh đích. */
  outFile: string;
  /** Tên model ghi hạn mức. */
  model: string;
  /** Khung hình, seed, ảnh tham chiếu. */
  opts: DrawOpts;
};

/** Vẽ một ảnh bằng `drawRequest.account`; token xoay lưu vào đúng secret của acc đó. */
async function codexDraw(drawRequest: CodexDrawRequest) {
  const { account, prompt, outFile, model, opts } = drawRequest;
  const drawOnceCodex = (p: string) =>
    withCodexAccountAuth(account, (auth) => codexImage(auth, p, aspect(opts), (fresh) => saveSecret(account.env, fresh), opts.refs ?? []));
  // Lượt không có công cụ vẽ: thử lại Codex vài lần trước khi bỏ sang AI vẽ dự phòng (Grok tốn credit, có thể đã hết).
  const draw = async (p: string): Promise<Buffer> => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await drawOnceCodex(p);
      } catch (e) {
        if (!isCodexToolMissing(e) || attempt >= TOOL_MISSING_RETRIES) throw e;
        console.warn(`⚠ Codex chưa có công cụ vẽ ở lượt này — vẽ lại (${attempt + 1}/${TOOL_MISSING_RETRIES})`);
        await new Promise((r) => setTimeout(r, TOOL_MISSING_WAIT_MS));
      }
    }
  };
  try {
    let buf: Buffer;
    try {
      buf = await draw(prompt);
    } catch (e) {
      // Bị chặn kiểm duyệt: vẽ lại 1 lần bằng prompt dịu thay vì bỏ sang AI khác (Cloudflare có thể đã hết quota → cả chương phải chờ).
      if (!isModerationBlock(e)) throw e;
      console.warn("⚠ Ảnh bị OpenAI chặn kiểm duyệt — vẽ lại bằng prompt dịu hơn");
      try {
        buf = await draw(softenPrompt(prompt));
      } catch (e2) {
        // Bản dịu vẫn bị chặn: 1 ảnh không được làm hỏng cả chương → vẽ cảnh nền không người, cùng phong cách.
        if (!isModerationBlock(e2)) throw e2;
        console.warn("⚠ Bản dịu vẫn bị chặn — dùng cảnh nền không có nhân vật");
        buf = await draw(safeScene());
      }
    }
    await saveImage(outFile, buf);
    void recordUsage(model, false);
  } catch (e) {
    if (e instanceof QuotaExhaustedError) void recordUsage(model, true);
    throw e;
  }
}

async function grokDraw(prompt: string, outFile: string, model: string, opts: DrawOpts) {
  const draw = (p: string) =>
    withGrokAuth((authJson) =>
      grokImage({
        authJson,
        prompt: p,
        aspect: aspect(opts),
        model,
        onRefresh: saveGrokAuthRefresh,
      }),
    );
  try {
    let buf: Buffer;
    try {
      buf = await draw(prompt);
    } catch (e) {
      if (!(e instanceof GrokContentFilteredError)) throw e;
      console.warn("⚠ Ảnh bị Grok chặn kiểm duyệt — vẽ lại bằng prompt dịu hơn");
      buf = await draw(softenPrompt(prompt));
    }
    await saveImage(outFile, buf);
    void recordUsage(model, false);
  } catch (e) {
    if (e instanceof QuotaExhaustedError) void recordUsage(model, true);
    throw e;
  }
}

const inflight = new Map<string, Promise<string | undefined>>();

/**
 * AI vẽ đã báo hết lượt/hết credit trong lượt chạy này — bỏ qua ở mọi ảnh sau. Hết lượt không tự hồi trong một lượt
 * dựng, mà mỗi lần thử vẫn phải xếp hàng sau khoá AI chung: video #10095 gọi Grok 307 lần sau khi nó đã hết credit,
 * góp phần làm lượt dựng chạm trần 355 phút của máy GitHub và mất trắng 5,6 giờ.
 */
const exhaustedImageProviders = new Set<ImageProviderId>();

async function drawOnce(prompt: string, outFile: string, opts: DrawOpts): Promise<string | undefined> {
  if (await validImage(outFile)) return undefined;
  await rm(outFile, { force: true });
  const configuredRoutes = preferRoute(await imageRouting(), opts.prefer);
  const allRoutes = isWebArtistGathering() ? configuredRoutes : routesForImmediateDraw(configuredRoutes, hasKey(CODEX_IMAGE_PROVIDER));
  if (!allRoutes.length) throw new Error(WEB_ARTIST_IMMEDIATE_DRAW_MESSAGE);
  const drawRoutes = allRoutes.filter((route) => !exhaustedImageProviders.has(route.provider));
  if (!drawRoutes.length) throw new QuotaExhaustedError(`Mọi AI vẽ đã hết lượt: ${allRoutes.map((route) => route.provider).join(", ")}`);
  let quota = 0;
  let last: unknown;
  for (const r of drawRoutes) {
    try {
      const model = r.model || DEFAULT_IMAGE_MODEL[r.provider];

      if (r.provider === WEB_IMAGE_PROVIDER) {
        const webRequest = { file: outFile, prompt, width: opts.width, height: opts.height };

        throw new WebArtistPendingError([webRequest]);
      }
      if (r.provider === CODEX_IMAGE_PROVIDER) {
        const drawOnAccount = (account: CodexAccount, accountModel: string) => codexDraw({ account, prompt, outFile, model: accountModel, opts });
        const codexModel = await drawOnCodexAccounts({ proModel: model, draw: drawOnAccount, errorSpendsQuota: isModerationBlock });

        return codexModel;
      }
      else if (r.provider === "grok") await grokDraw(prompt, outFile, model, opts);
      else if (r.provider === "gemini") await geminiImage(prompt, outFile, model, opts);
      else if (r.provider === "openai") await openaiImage(prompt, outFile, model, opts);
      else if (r.provider === "deepinfra") await deepinfraFlux(prompt, outFile, model, opts);
      else if (hasCloudflare()) await cloudflareFlux(prompt, outFile, r.model || CF_MODEL);
      else {
        await pollinations(prompt, outFile, opts);
        return "pollinations";
      }
      return r.provider === "cloudflare" ? r.model || CF_MODEL : model;
    } catch (e) {
      if (e instanceof WebArtistPendingError) {
        throw e;
      }

      last = e;
      if (e instanceof QuotaExhaustedError) {
        quota++;
        exhaustedImageProviders.add(r.provider);
        console.warn(`⚠ ${r.provider} hết lượt vẽ — bỏ qua AI này cho các ảnh còn lại của lượt dựng`);
      }
      if (drawRoutes.length > 1) console.warn(`⚠ Vẽ ảnh bằng ${r.provider} lỗi, thử AI vẽ kế tiếp:`, e instanceof Error ? e.message.slice(0, 200) : e);
    }
  }
  if (quota === drawRoutes.length) throw last;
  throw last instanceof Error ? last : new Error(String(last));
}

const aspect = (o: DrawOpts) => (o.width > o.height ? "16:9" : o.width < o.height ? "9:16" : "1:1");

/** Gemini Nano Banana qua Interactions API (cùng GEMINI_API_KEY). */
async function geminiImage(prompt: string, outFile: string, model: string, opts: DrawOpts) {
  let last = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    await waitForStudioAi();
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST",
      headers: { "x-goog-api-key": process.env.GEMINI_API_KEY!, "Content-Type": "application/json", "Api-Revision": "2026-05-20" },
      body: JSON.stringify({
        model,
        input: prompt.slice(0, 4000),
        response_format: { type: "image", mime_type: "image/jpeg", aspect_ratio: aspect(opts), image_size: "1K" },
      }),
      signal: AbortSignal.timeout(180_000),
    }).catch((e: unknown) => (e instanceof Error ? e : new Error(String(e))));
    if (res instanceof Error) {
      last = res.message;
    } else {
      type Block = { type?: string; data?: string };
      const body = await res.json().catch(() => ({}));
      const blocks: Block[] = (body?.steps ?? []).flatMap((s: { content?: Block[] }) => s.content ?? []);
      const data: string | undefined = body?.output_image?.data ?? blocks.findLast((b) => b.type === "image" && b.data)?.data;
      if (res.ok && data) {
        await saveImage(outFile, Buffer.from(data, "base64"));
        void recordUsage(model, false);
        return;
      }
      last = `${res.status} ${body?.error?.message ?? "không có ảnh"}`;
      if (res.status === 429 && /per day|quota|billing/i.test(last)) throw new QuotaExhaustedError(`Gemini hết quota vẽ ảnh: ${last}`);
      if (res.status !== 429 && res.status < 500) break;
    }
    await sleep(5_000 * (attempt + 1));
  }
  throw new Error(`Gemini vẽ ảnh lỗi: ${last}`);
}

let openai: OpenAI | undefined;

/** GPT Image của OpenAI (cùng OPENAI_API_KEY). */
async function openaiImage(prompt: string, outFile: string, model: string, opts: DrawOpts) {
  openai ??= new OpenAI({ apiKey: process.env.OPENAI_API_KEY, fetch: studioAiFetch });
  const a = aspect(opts);
  await waitForStudioAi();
  try {
    const res = await openai.images.generate({
      model,
      prompt: prompt.slice(0, 4000),
      size: a === "16:9" ? "1536x1024" : a === "9:16" ? "1024x1536" : "1024x1024",
      quality: "medium",
      output_format: "jpeg",
      n: 1,
    });
    const data = res.data?.[0]?.b64_json;
    if (!data) throw new Error("OpenAI không trả ảnh");
    await saveImage(outFile, Buffer.from(data, "base64"));
    void recordUsage(model, false);
  } catch (e) {
    if (e instanceof OpenAI.RateLimitError && /insufficient_quota|quota|billing/i.test(e.message)) {
      throw new QuotaExhaustedError(`OpenAI hết hạn mức vẽ ảnh: ${e.message}`);
    }
    throw e;
  }
}

/** Kích thước cho FLUX: bội số 64, tối đa ~1,3 MP (giá DeepInfra tính theo diện tích × số bước). */
export function fluxSize(o: DrawOpts) {
  const scale = Math.min(1, Math.sqrt((1280 * 1024) / (o.width * o.height)));
  const r64 = (n: number) => Math.max(256, Math.round((n * scale) / 64) * 64);
  return `${r64(o.width)}x${r64(o.height)}`;
}

/**
 * FLUX trên DeepInfra (API kiểu OpenAI, trả JPEG base64). Trả theo lượng dùng: $0.0005 × MP × số bước → ~0,002 USD/ảnh.
 * Hết tiền / thẻ lỗi (402) → QuotaExhaustedError để video chờ thay vì lỗi hẳn.
 */
async function deepinfraFlux(prompt: string, outFile: string, model: string, opts: DrawOpts) {
  let last = "";
  let size = fluxSize(opts);
  for (let attempt = 0; attempt < 4; attempt++) {
    await waitForStudioAi();
    const res = await fetch("https://api.deepinfra.com/v1/openai/images/generations", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.DEEPINFRA_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model, prompt: prompt.slice(0, 2000), size, n: 1 }),
      signal: AbortSignal.timeout(120_000),
    }).catch((e: unknown) => (e instanceof Error ? e : new Error(String(e))));
    if (res instanceof Error) {
      last = res.message;
    } else {
      const body = await res.json().catch(() => ({}));
      const data: string | undefined = body?.data?.[0]?.b64_json;
      if (res.ok && data) {
        await saveImage(outFile, Buffer.from(data, "base64"));
        void recordUsage(model, false);
        return;
      }
      last = `${res.status} ${JSON.stringify(body?.error ?? body?.detail ?? body).slice(0, 200)}`;
      if (res.status === 402 || /insufficient|balance|payment|billing/i.test(last)) {
        void recordUsage(model, true);
        throw new QuotaExhaustedError(`DeepInfra hết tiền / chưa thêm thẻ: ${last}`);
      }
      // Kích thước lạ bị từ chối → thử khung vuông chuẩn (ffmpeg tự cắt khung sau).
      if (res.status === 400 || res.status === 422) {
        if (size === "1024x1024") break;
        size = "1024x1024";
        continue;
      }
      if (res.status === 401 || res.status === 403) break;
    }
    await sleep(4_000 * (attempt + 1));
  }
  throw new Error(`DeepInfra vẽ ảnh lỗi: ${last}`);
}

/** Flux trên Cloudflare Workers AI: ảnh vuông 1024×1024, free 10k neuron/ngày (~1 video). */
async function cloudflareFlux(prompt: string, outFile: string, model = CF_MODEL) {
  let last = "";
  for (let attempt = 0; attempt < 5; attempt++) {
    await waitForStudioAi();
    try {
      const res = await fetch(cfUrl(model), {
        method: "POST",
        headers: cfHeaders(),
        body: JSON.stringify({ prompt: prompt.slice(0, 2000), steps: 4 }),
        signal: AbortSignal.timeout(120_000),
      });
      const body = await res.json().catch(() => ({}));
      const image = body?.result?.image;
      if (res.ok && image) {
        await saveImage(outFile, Buffer.from(image, "base64"));
        void recordUsage(model, false);
        return;
      }
      last = `${res.status} ${JSON.stringify(body?.errors ?? body).slice(0, 200)}`;
      if (res.status === 429 && isDaily(last)) {
        void recordUsage(model, true);
        throw new QuotaExhaustedError("Hết quota ảnh Cloudflare — video chờ lượt sau.");
      }
    } catch (e) {
      if (e instanceof QuotaExhaustedError) throw e;
      last = String(e);
    }
    await sleep(5_000 * (attempt + 1));
  }
  throw new Error(`Cloudflare Flux lỗi: ${last}`);
}

function pollinations(prompt: string, outFile: string, opts: { width: number; height: number; seed: number }) {
  const job = queue.then(() => fetchImage(prompt, outFile, opts));
  queue = job.catch(() => {});
  return job;
}

async function fetchImage(prompt: string, outFile: string, opts: { width: number; height: number; seed: number }) {
  const url = new URL(`https://image.pollinations.ai/prompt/${encodeURIComponent(prompt.slice(0, 900))}`);
  url.searchParams.set("width", String(opts.width));
  url.searchParams.set("height", String(opts.height));
  url.searchParams.set("seed", String(opts.seed));
  url.searchParams.set("nologo", "true");
  const headers: Record<string, string> = {};
  if (process.env.POLLINATIONS_TOKEN) headers.Authorization = `Bearer ${process.env.POLLINATIONS_TOKEN}`;

  // IP máy GitHub dùng chung nên hay bị giới hạn → thử tới 15 phút cho mỗi ảnh.
  const deadline = Date.now() + 15 * 60_000;
  let last = "";
  for (let attempt = 0; Date.now() < deadline; attempt++) {
    await sleep(Math.max(0, lastAt + GAP_MS - Date.now()));
    await waitForStudioAi();
    lastAt = Date.now();
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(120_000) });
      const type = res.headers.get("content-type") ?? "";
      if (res.ok && type.startsWith("image/")) {
        await saveImage(outFile, Buffer.from(await res.arrayBuffer()));
        return;
      }
      const body = await res.text();
      last = `${res.status} ${body.slice(0, 200)}`;
      const retryAfter = Number(body.match(/Retry after (\d+)s/)?.[1]);
      if (retryAfter) lastAt = Date.now() + retryAfter * 1000 + 2000 - GAP_MS;
      else await sleep(Math.min(60_000, 10_000 * (attempt + 1)));
    } catch (e) {
      last = String(e);
      await sleep(10_000);
    }
  }
  throw new Error(`Tạo ảnh lỗi: ${last}`);
}
