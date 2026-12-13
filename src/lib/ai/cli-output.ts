import { QuotaExhaustedError } from "./gemini";
import type { CliKind } from "./cli";

/** Lấy object JSON cuối cùng trong stdout (CLI đôi khi in cảnh báo trước). */
export function lastJson(text: string): Record<string, unknown> | null {
  const t = text.trim();
  try {
    return JSON.parse(t);
  } catch {
    const lines = t.split("\n");
    for (let i = lines.length - 1; i >= 0; i--) {
      if (!lines[i].trimStart().startsWith("{")) continue;
      try {
        return JSON.parse(lines.slice(i).join("\n"));
      } catch {
        /* thử dòng trước */
      }
    }
    return null;
  }
}

const QUOTA = /usage limit|rate.?limit|quota|\b429\b|resource.?exhausted|limit reached|hit your (?:(?:session|weekly|monthly|plan) )?limit|too many requests|out of credits/i;
const AUTH = /\b401\b|unauthori[sz]ed|not logged in|please log ?in|invalid.{0,20}(token|credential|grant)|expired|authenticat/i;

/** Phân loại lỗi CLI: hết lượt gói → QuotaExhaustedError; hết đăng nhập → lỗi kèm cách đăng nhập lại; còn lại lỗi thường. */
export function classify(kind: CliKind, message: string): Error {
  // Lý do lỗi thường ở CUỐI log (đầu log là prompt lặp lại) → giữ 300 ký tự cuối (#89: thông báo chỉ còn prompt, mất lý do).
  const msg = message.replace(/^\s*at .+$/gm, "").replace(/\s+/g, " ").trim().slice(-300) || "lỗi không rõ";
  if (QUOTA.test(msg)) return new QuotaExhaustedError(`${kind} (gói) hết lượt: ${msg}`);
  if (AUTH.test(msg)) return new Error(`${kind} (gói) đăng nhập hết hạn — chạy lại "node scripts/ai-login.mjs ${kind}" rồi dán vào Cài đặt AI. (${msg})`);
  return new Error(`${kind} (gói) lỗi: ${msg}`);
}

/**
 * Như `classify` nhưng soi MỌI câu lỗi (mỗi phần tử một câu, không cắt 300 ký tự cuối chung): câu đầu tiên báo hết lượt thắng,
 * rồi tới câu báo hết đăng nhập — nhiễu "Reconnecting…" sau đó không che được lý do thật.
 */
export function classifyAny(kind: CliKind, messages: string[]): Error {
  const decisive = messages.find((message) => QUOTA.test(message)) ?? messages.find((message) => AUTH.test(message));
  return classify(kind, decisive ?? messages.join(" | "));
}
