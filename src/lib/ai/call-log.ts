/** Nhật ký từng lượt gọi AI: phân loại lỗi và dựng dòng ghi — thuần, không đụng DB. */
import { AiCallOutcome } from "./enums/AiCallOutcome.enum";
import { AiErrorCause } from "./enums/AiErrorCause.enum";

export { AiCallOutcome, AiErrorCause };

/** Độ dài tối đa của thông điệp lỗi lưu trong nhật ký. */
export const ERROR_MESSAGE_MAX_LENGTH = 300;

/** Nơi che chuỗi giống khoá/token trước khi lưu. */
const REDACTED = "[đã che]";

/** Các dạng giống khoá/token bị che: Bearer, `key=giá trị`, tiền tố khoá quen thuộc, chuỗi base64/liền dài. */
const SECRET_PATTERNS: readonly RegExp[] = [
  /\b(?:Bearer|Basic)\s+\S+/gi,
  /\b(?:api[_-]?key|token|secret|password|authorization)\s*[=:]\s*\S{6,}/gi,
  /\b(?:sk|pk|ghp|gho|xox[a-z])[-_]\S{4,}/gi,
];

/** Chuỗi liền dài chỉ bị che khi có cả chữ lẫn số và không bắt đầu bằng "/" (đường dẫn file giữ nguyên). */
const LONG_TOKEN = /[A-Za-z0-9+/_-]{20,}={0,2}/g;

/**
 * Che chuỗi dài giống khoá/token (base64, hex) nhưng giữ đường dẫn file.
 * @param text - thông điệp đã che các dạng khoá rõ ràng
 * @returns thông điệp đã che thêm chuỗi dài giống khoá
 */
function maskLongTokens(text: string): string {
  const mask = (match: string): string => {
    const looksLikeKey = /\d/.test(match) && /[A-Za-z]/.test(match) && !match.startsWith("/");

    return looksLikeKey ? REDACTED : match;
  };

  return text.replace(LONG_TOKEN, mask);
}

/** Quy tắc phân loại theo thứ tự ưu tiên: cái đầu khớp thì dùng. */
const CAUSE_RULES: readonly { cause: AiErrorCause; pattern: RegExp }[] = [
  { cause: AiErrorCause.Timeout, pattern: /timeout|timed out|hết giờ|không trả lời sau|quá \d+ (giây|phút)/i },
  { cause: AiErrorCause.Quota, pattern: /hết (lượt|khung|quota|hạn mức)|usage limit|quota|rate.?limit|\b429\b|too many requests/i },
  { cause: AiErrorCause.Connection, pattern: /không phản hồi|mất kết nối|econn|enotfound|socket hang up|fetch failed|network|disconnect|\b50[234]\b/i },
  { cause: AiErrorCause.Output, pattern: /json|schema|không hợp lệ|trang đăng nhập|sai định dạng|unexpected token|đầu ra|rỗng/i },
];

/**
 * Phân loại nguyên nhân lỗi từ thông điệp; không khớp quy tắc nào thì `Other`.
 * @param message - thông điệp lỗi gốc
 * @returns nguyên nhân lỗi
 */
export function classifyAiError(message: string): AiErrorCause {
  const rule = CAUSE_RULES.find(({ pattern }) => pattern.test(message));

  return rule ? rule.cause : AiErrorCause.Other;
}

/**
 * Gộp khoảng trắng, che chuỗi giống khoá và cắt còn `ERROR_MESSAGE_MAX_LENGTH` ký tự.
 * @param message - thông điệp lỗi gốc
 * @returns thông điệp an toàn để lưu
 */
export function trimErrorMessage(message: string): string {
  const collapsed = message.replace(/\s+/g, " ").trim();
  const explicit = SECRET_PATTERNS.reduce((text, pattern) => text.replace(pattern, REDACTED), collapsed);
  const redacted = maskLongTokens(explicit);

  return redacted.slice(0, ERROR_MESSAGE_MAX_LENGTH);
}

/** Một lượt gọi vừa kết thúc, đủ để dựng dòng nhật ký. */
export type CallLogInput = {
  /** Id việc AI. */
  job: string;
  /** Nhà cung cấp đã chạy. */
  provider: string;
  /** Model đã chạy ("" = mặc định của nhà cung cấp). */
  model: string;
  /** Lượt có kết quả. */
  ok: boolean;
  /** Lượt chạm giới hạn gói. */
  limited: boolean;
  /** Thời gian chạy (mili giây). */
  durationMs: number;
  /** Lỗi gốc của lượt thất bại. */
  error?: unknown;
  /** Lượt `sensitivePrompt`: vẫn phân loại nguyên nhân nhưng không lưu thông điệp lỗi. */
  redactMessage?: boolean;
  /** Thời điểm kết thúc (mặc định: bây giờ). */
  now?: Date;
};

/** Dòng `ai_call_log`. */
export type CallLogRow = {
  /** Lúc lượt gọi kết thúc. */
  at: Date;
  /** Id việc AI. */
  job: string;
  /** Nhà cung cấp đã chạy. */
  provider: string;
  /** Model đã chạy. */
  model: string;
  /** Kết quả lượt gọi. */
  outcome: AiCallOutcome;
  /** Nguyên nhân lỗi; null khi thành công. */
  cause: AiErrorCause | null;
  /** Thông điệp lỗi rút gọn; null khi thành công hoặc không có. */
  errorMessage: string | null;
  /** Thời gian chạy (mili giây). */
  durationMs: number;
};

/**
 * Thông điệp rút gọn của lỗi gốc.
 * @param error - lỗi gốc, có thể không phải `Error`
 * @returns thông điệp, hoặc null khi không có lỗi hoặc thông điệp rỗng
 */
function messageOf(error: unknown): string | null {
  if (error === undefined || error === null) return null;

  const raw: string = error instanceof Error ? error.message : String(error);
  const trimmed = trimErrorMessage(raw);

  return trimmed === "" ? null : trimmed;
}

/**
 * Kết quả lượt gọi: chạm giới hạn gói thắng, rồi tới thành công/lỗi.
 * @param call - lượt gọi vừa kết thúc
 * @returns kết quả lượt gọi
 */
function outcomeOf(call: CallLogInput): AiCallOutcome {
  if (call.limited) return AiCallOutcome.Quota;

  return call.ok ? AiCallOutcome.Ok : AiCallOutcome.Failed;
}

/**
 * Nguyên nhân lỗi: hết quota luôn là `Quota`; lỗi không có thông điệp là `Other`.
 * @param outcome - kết quả lượt gọi
 * @param message - thông điệp đã rút gọn
 * @returns nguyên nhân, null khi lượt thành công
 */
function causeOf(outcome: AiCallOutcome, message: string | null): AiErrorCause | null {
  if (outcome === AiCallOutcome.Ok) return null;
  if (outcome === AiCallOutcome.Quota) return AiErrorCause.Quota;

  return message === null ? AiErrorCause.Other : classifyAiError(message);
}

/**
 * Dựng dòng nhật ký từ một lượt gọi: lượt thành công không mang nguyên nhân hay thông điệp.
 * @param call - lượt gọi vừa kết thúc
 * @returns dòng ghi vào `ai_call_log`
 */
export function buildCallLogRow(call: CallLogInput): CallLogRow {
  const outcome = outcomeOf(call);
  const rawMessage = outcome === AiCallOutcome.Ok ? null : messageOf(call.error);
  const errorMessage = call.redactMessage ? null : rawMessage;
  const cause = causeOf(outcome, rawMessage);

  return {
    at: call.now ?? new Date(),
    job: call.job,
    provider: call.provider,
    model: call.model,
    outcome,
    cause,
    errorMessage,
    durationMs: call.durationMs,
  };
}
