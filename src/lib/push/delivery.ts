/** Kết quả một lần gửi tới một subscription; `statusCode` chỉ có khi push service trả lỗi HTTP. */
export type PushAttempt = { endpoint: string; statusCode?: number };

const HTTP_NOT_FOUND = 404;
const HTTP_GONE = 410;
const GONE_STATUS_CODES = new Set([HTTP_NOT_FOUND, HTTP_GONE]);

/** Endpoint mà push service báo đã huỷ/hết hạn (404/410) — cần xoá khỏi DB; lỗi khác (429, 5xx, mạng) là tạm thời, giữ lại. */
export function goneEndpoints(attempts: PushAttempt[]): string[] {
  return attempts.filter((a) => a.statusCode !== undefined && GONE_STATUS_CODES.has(a.statusCode)).map((a) => a.endpoint);
}
