/** Nội dung lỗi có thể hiển thị nguyên văn tại Studio. */
export class RadioEditConflict extends Error {}

/** Chỉ ghi mã lỗi hạ tầng, HTTP status và ID job. Nội dung SQL/HTTP có thể chứa lời biên tập. */
export function logRadioEditorError(operation: string, error: unknown, jobId?: number) {
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
  const code = cause instanceof Error && "code" in cause ? String(cause.code) : "";
  const http = cause instanceof Error && /^Không gọi được GitHub Actions: (\d{3})\b/u.exec(cause.message);
  const reason = cause instanceof RadioEditConflict ? cause.message : undefined;
  const diagnostic = {
    jobId, reason, httpStatus: http ? Number(http[1]) : undefined,
    code: /^(?:[A-Z0-9]{5}|ECONNRESET|ECONNREFUSED|ENOTFOUND|ETIMEDOUT)$/u.test(code) ? code : undefined,
    type: cause instanceof TypeError ? "TypeError" : "Error",
  };
  console.error("[radio-editor]", operation, diagnostic);
}

/** Chỉ lỗi nghiệp vụ đã kiểm soát được gửi nguyên văn cho người dùng. */
export function radioActionFailure(error: unknown, message: string) {
  if (error instanceof RadioEditConflict) return { ok: false as const, message: error.message };

  logRadioEditorError(message, error);

  return { ok: false as const, message };
}
