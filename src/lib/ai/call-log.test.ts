import { describe, expect, it } from "vitest";
import { AiCallOutcome, AiErrorCause, buildCallLogRow, classifyAiError, ERROR_MESSAGE_MAX_LENGTH, trimErrorMessage } from "./call-log";

const base = { job: "writer", provider: "codex-cli", model: "gpt-6.2-astra", durationMs: 2400, now: new Date("2026-12-22T01:00:00Z") } as const;

describe("classifyAiError (AC-3)", () => {
  it.each([
    ["Codex hết khung 5 giờ, usage limit reached", AiErrorCause.Quota],
    ["429 Too Many Requests", AiErrorCause.Quota],
    ["Extension không phản hồi ở chatgpt.com", AiErrorCause.Connection],
    ["ECONNRESET socket hang up", AiErrorCause.Connection],
    ["Gemini web không trả lời sau 30 phút (timeout)", AiErrorCause.Timeout],
    ["Ảnh trả về là trang đăng nhập thay vì ảnh", AiErrorCause.Output],
    ["JSON không hợp lệ: Unexpected token", AiErrorCause.Output],
    ["lỗi lạ chưa biết", AiErrorCause.Other],
  ])("%s -> %s", (message, cause) => {
    expect(classifyAiError(message)).toBe(cause);
  });
});

describe("trimErrorMessage (AC-2)", () => {
  it("cắt tối đa ERROR_MESSAGE_MAX_LENGTH ký tự và gộp khoảng trắng", () => {
    const trimmed = trimErrorMessage(`  a\n\n b ${"x".repeat(1000)}`);
    expect(trimmed.length).toBeLessThanOrEqual(ERROR_MESSAGE_MAX_LENGTH);
    expect(trimmed.startsWith("a b ")).toBe(true);
  });

  it("che chuỗi giống khoá/token", () => {
    const trimmed = trimErrorMessage("401 Bearer sk-ant-api03-AbCdEfGhIjKlMnOpQrStUvWxYz0123456789 sai");
    expect(trimmed).not.toContain("AbCdEfGhIjKlMnOpQrStUvWxYz0123456789");
    expect(trimmed).toContain("[đã che]");
  });
});

describe("buildCallLogRow (AC-2)", () => {
  it("lượt thành công không có nguyên nhân và thông điệp", () => {
    expect(buildCallLogRow({ ...base, ok: true, limited: false })).toEqual({
      at: base.now, job: "writer", provider: "codex-cli", model: "gpt-6.2-astra", outcome: AiCallOutcome.Ok, cause: null, errorMessage: null, durationMs: 2400,
    });
  });

  it("hết quota ghi outcome quota, nguyên nhân het-luot dù thông điệp không có từ khoá", () => {
    const row = buildCallLogRow({ ...base, ok: false, limited: true, error: new Error("Hết lượt mọi AI") });
    expect(row).toMatchObject({ outcome: AiCallOutcome.Quota, cause: AiErrorCause.Quota, errorMessage: "Hết lượt mọi AI" });
  });

  it("lỗi thường được phân loại theo thông điệp, lỗi không phải Error vẫn có thông điệp", () => {
    expect(buildCallLogRow({ ...base, ok: false, limited: false, error: "Extension không phản hồi" })).toMatchObject({ outcome: AiCallOutcome.Failed, cause: AiErrorCause.Connection, errorMessage: "Extension không phản hồi" });
    expect(buildCallLogRow({ ...base, ok: false, limited: false })).toMatchObject({ outcome: AiCallOutcome.Failed, cause: AiErrorCause.Other, errorMessage: null });
  });
});

describe("review vòng 1: bảo mật nhật ký", () => {
  it("redactMessage (sensitivePrompt): giữ nguyên nhân phân loại, không lưu thông điệp", () => {
    const row = buildCallLogRow({ ...base, ok: false, limited: false, error: new Error("Extension không phản hồi: prompt riêng tư abc"), redactMessage: true });
    expect(row).toMatchObject({ cause: AiErrorCause.Connection, errorMessage: null });
  });
  it.each([
    ["token base64 có + / =", "lỗi dGhpcyBpcyBhIHRlc3Qr/Zm9v+YmFyMTIzNDU2Nzg5MA== xong"],
    ["Bearer ngắn", "401 Authorization: Bearer abc123 từ chối"],
    ["key=giá trị ngắn", "thiếu api_key=sk-1234 trong cấu hình"],
  ])("che %s", (_name, message) => {
    const masked = trimErrorMessage(message);
    expect(masked).toContain("[đã che]");
    expect(masked).not.toMatch(/dGhpcyBpcyBhIHRlc3Qr|abc123|sk-1234/);
  });
  it("câu thường không bị che", () => {
    expect(trimErrorMessage("Extension không phản hồi ở chatgpt.com, lần thử thứ 3")).toBe("Extension không phản hồi ở chatgpt.com, lần thử thứ 3");
  });
});

describe("review vòng 2: không che đường dẫn file", () => {
  it.each([
    "ENOENT: no such file '/home/app/data/long-directory-name/file.txt'",
    "không mở được src/lib/ai/trace-model.ts tại /var/lib/application/output-directory/result",
    "ENOENT C:/Users/admin/ma-ton-studio-feat-STUDIO-AGENTS/.env.local",
  ])("giữ nguyên: %s", (message) => {
    expect(trimErrorMessage(message)).toBe(message);
  });
  it("vẫn che chuỗi giống khoá nằm cạnh đường dẫn", () => {
    const masked = trimErrorMessage("ENOENT /tmp/x token sk-live-AbCdEf123456 và dGhpcyBpcyBhIHRlc3Qr/Zm9v+YmFyMTIzNDU2Nzg5MA==");
    expect(masked).toContain("ENOENT /tmp/x");
    expect(masked).not.toMatch(/AbCdEf123456|dGhpcyBpcyBhIHRlc3Qr/);
  });
});
