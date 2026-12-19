import type { ImageProviderId } from "@/lib/ai/routing";
import type { SourceDay } from "@/lib/ai/sources";
import type { LiveStatus } from "./types";

/** Tên model trong ai_usage ứng với từng nguồn vẽ ảnh (xem `drawOnce` ở pipeline/images.ts; "codex (gói)" là dòng hết lượt gói Codex do CLI ghi). */
const IMAGE_PROVIDER_MODEL: Record<ImageProviderId, RegExp> = {
  codex: /^(gpt-image|codex)( Plus)? \(gói\)$/i,
  grok: /^grok-imagine/i,
  cloudflare: /^@cf\//i,
  deepinfra: /black-forest-labs\//i,
  gemini: /nano-banana|gemini.*image|imagen/i,
  openai: /^gpt-image-\d/i,
  web: /^chatgpt-web$/i,
};

/** Kết quả gộp các nguồn vẽ ảnh đang được cấu hình. */
export type ImageQuota = {
  /** `true` khi MỌI nguồn trong cấu hình đều có dòng hôm nay và dòng nào cũng hết lượt. */
  exhausted: boolean;
  /** `true` khi có ít nhất một nguồn trong cấu hình hết lượt. */
  anyLimited: boolean;
  /** Tổng lượt vẽ hôm nay của các nguồn trong cấu hình. */
  calls: number;
};

/** Các dòng model hôm nay của một nguồn vẽ; nguồn chưa có dòng nào thì mảng rỗng. */
function modelRowsOf(provider: ImageProviderId, today: LiveStatus["today"]): { calls: number; limited: boolean }[] {
  const pattern = IMAGE_PROVIDER_MODEL[provider];
  const days = Object.values(today).filter((day): day is SourceDay => Boolean(day));
  const rows = days.flatMap((day) => day.models);

  return rows.filter((row) => pattern.test(row.model));
}

/** Nguồn hết lượt khi có dòng hôm nay và mọi dòng đều limited; chưa có dòng = còn lượt. */
function isProviderExhausted(rows: { limited: boolean }[]): boolean {
  return rows.length > 0 && rows.every((row) => row.limited);
}

/** Gộp lượt dùng hôm nay của các nguồn trong cấu hình vẽ ảnh (`image_routing`) thành trạng thái hết lượt. */
export function imageQuotaOf(today: LiveStatus["today"], routes: ImageProviderId[]): ImageQuota {
  const providers = [...new Set(routes)];
  const providerRows = providers.map((provider) => modelRowsOf(provider, today));
  const exhaustedFlags = providerRows.map(isProviderExhausted);
  const calls = providerRows.flat().reduce((total, row) => total + row.calls, 0);
  const exhausted = providers.length > 0 && exhaustedFlags.every(Boolean);

  const anyLimited = exhaustedFlags.some(Boolean);

  return { exhausted, anyLimited, calls };
}
