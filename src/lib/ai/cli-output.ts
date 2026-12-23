import { ACCESS_DISABLED } from "./constants/cli-access.constant";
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

/** Dấu hiệu tài khoản hết đăng nhập, cần đăng nhập lại. */
const AUTH = /\b401\b|unauthori[sz]ed|not logged in|please log ?in|invalid.{0,20}(token|credential|grant)|(token|session|credential|login).{0,30}(expired|revoked)|(failed to|not) authenticate|authentication.?(error|failed|required)|please run \/login|sign in again/i;

/** Tài khoản này không dùng được (hết đăng nhập hoặc bị tắt quyền), tài khoản khác vẫn có thể trả lời. */
export class AccountUnavailableError extends Error {}

/** Dấu hiệu CLI báo đầu ra vượt giới hạn token. */
const OUTPUT_LIMIT = /output.{0,20}(token|limit|maximum)|max.?output|max_tokens|response.{0,30}(too long|exceeded)|truncated|length limit/i;

/** Số ký tự tối đa mỗi dòng stderr đưa vào thông báo. */
const STDERR_LINE_CHARS = 200;

/** Số dòng đầu stderr đưa vào thông báo. */
const STDERR_LINES = 2;

/** Dòng ngắn hơn ngưỡng này không bị coi là bản lặp lại của prompt. */
const PROMPT_ECHO_MIN_CHARS = 20;

/** Số mili giây trong một giây. */
const MS_PER_SECOND = 1000;

/** Số ký tự cuối log dùng để nhận diện lỗi đầu ra vượt giới hạn (đầu log hay lặp prompt). */
const DIAGNOSTIC_TAIL_CHARS = 600;

/** Dòng stderr nêu lỗi thật; CLI in cảnh báo và banner trước dòng này. */
const ERROR_LINE = /^error\b/i;

/** Dòng báo đang nối lại; CLI lặp nhiều lần trước khi nêu lý do cuối. */
const RECONNECT_LINE = /^error:?\s*reconnecting/i;

/** Token/khoá bí mật thường gặp trong log: khoá `sk-…`, `Bearer …`, JWT và chuỗi base64 dài. */
const SECRET = /sk-[\w-]{8,}|Bearer\s+\S+|eyJ[\w-]+\.[\w-]+\.[\w-]+|[A-Za-z0-9_+/=-]{40,}/g;

/** Kết quả một lượt CLI thất bại, đủ để giải thích nguyên nhân. */
export type CliRunFailure = {
  /** Exit code, null khi bị signal giết. */
  code: number | null;
  /** Signal giết tiến trình, null khi tự thoát. */
  signal: NodeJS.Signals | null;
  /** Thời gian chạy, mili giây. */
  elapsedMs: number;
  /** Quá hạn cứng nên bị giết. */
  timedOut: boolean;
  /** Stdout đã thu. */
  stdout: string;
  /** Stderr đã thu. */
  stderr: string;
  /** Prompt đã gửi, để loại các dòng log chỉ lặp lại prompt. */
  prompt: string;
};

/**
 * Tối đa 2 dòng stderr nêu lý do, bỏ dòng lặp prompt, che secret, cắt ngắn.
 * @param stderr - Stderr đã thu.
 * @param prompt - Prompt đã gửi.
 * @returns Các dòng báo lỗi nếu có, ngược lại là các dòng đầu log.
 */
function stderrReason(stderr: string, prompt: string): string {
  const lines = stderr.split("\n").map((line) => line.trim()).filter(Boolean);
  const own = lines.filter((line) => line.length < PROMPT_ECHO_MIN_CHARS || !prompt.includes(line));
  const errorLines = own.filter((line) => ERROR_LINE.test(line) && !RECONNECT_LINE.test(line));
  const reasonLines = errorLines.length ? errorLines : own;
  const head = reasonLines.slice(0, STDERR_LINES).map((line) => line.replace(SECRET, "***").slice(0, STDERR_LINE_CHARS));

  return head.join(" ⏎ ");
}

/**
 * Phân loại lượt CLI thất bại kèm nguyên nhân: hết lượt / hết đăng nhập như `classify`; còn lại nói rõ quá thời gian,
 * đầu ra vượt giới hạn, hay lỗi khác (exit code, signal, thời gian chạy, đầu stderr — không lộ prompt/secret).
 */
export function classifyRun(kind: CliKind, run: CliRunFailure): Error {
  const text = `${run.stderr}\n${run.stdout}`;
  const decisive = classify(kind, text);
  if (decisive instanceof QuotaExhaustedError || decisive instanceof AccountUnavailableError) return decisive;

  const seconds = Math.round(run.elapsedMs / MS_PER_SECOND);
  const facts = `exit ${run.code ?? "—"}${run.signal ? `, signal ${run.signal}` : ""}, chạy ${seconds}s`;
  const reason = stderrReason(run.stderr, run.prompt);
  const detail = reason ? `; stderr: ${reason}` : "";
  if (run.timedOut) return new Error(`${kind} (gói) quá thời gian (${facts})${detail}`);
  if (OUTPUT_LIMIT.test(text.slice(-DIAGNOSTIC_TAIL_CHARS))) return new Error(`${kind} (gói) vượt giới hạn đầu ra (${facts})${detail}`);

  return new Error(`${kind} (gói) lỗi (${facts})${detail}`);
}

/**
 * Phân loại lỗi CLI: hết lượt gói → QuotaExhaustedError; hết đăng nhập hoặc bị tắt quyền → AccountUnavailableError; còn lại lỗi thường.
 * @param kind - CLI đã chạy.
 * @param message - Log hoặc câu lỗi của CLI.
 * @returns Lỗi đã phân loại, chỉ giữ phần cuối log.
 */
export function classify(kind: CliKind, message: string): Error {
  // Lý do lỗi thường ở CUỐI log (đầu log là prompt lặp lại) → giữ 300 ký tự cuối (#89: thông báo chỉ còn prompt, mất lý do).
  const msg = message.replace(/^\s*at .+$/gm, "").replace(/\s+/g, " ").trim().slice(-300) || "lỗi không rõ";
  if (QUOTA.test(msg)) return new QuotaExhaustedError(`${kind} (gói) hết lượt: ${msg}`);
  if (ACCESS_DISABLED.test(msg)) return new AccountUnavailableError(`${kind} (gói) lỗi: ${msg}`);
  if (AUTH.test(msg)) return new AccountUnavailableError(`${kind} (gói) đăng nhập hết hạn — chạy lại "node scripts/ai-login.mjs ${kind}" rồi dán vào Cài đặt AI. (${msg})`);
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
