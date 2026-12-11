import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QuotaExhaustedError } from "./gemini";
import { grokChat, grokNeedsRefresh, parseGrokAuth, type GrokAuth } from "./grok";

vi.mock("@/lib/ai/studio-pause", () => ({ waitForStudioAi: async () => {} }));

const auth = (last_refresh: string | undefined, expires_in: number | undefined): GrokAuth => ({
  tokens: { access_token: "a", refresh_token: "r", expires_in },
  last_refresh,
});

describe("grokNeedsRefresh", () => {
  const now = Date.parse("2026-12-01T12:00:00Z");
  it("còn hạn xa → không làm mới", () => expect(grokNeedsRefresh(auth("2026-12-01T11:30:00Z", 3600), now)).toBe(false));
  it("còn dưới 5 phút → làm mới", () => expect(grokNeedsRefresh(auth("2026-12-01T11:04:00Z", 3600), now)).toBe(true));
  it("không biết hạn → làm mới", () => {
    expect(grokNeedsRefresh(auth(undefined, 3600), now)).toBe(true);
    expect(grokNeedsRefresh(auth("2026-12-01T11:30:00Z", undefined), now)).toBe(true);
  });
});

describe("parseGrokAuth", () => {
  it("thiếu refresh_token → báo đăng nhập lại", () => expect(() => parseGrokAuth(JSON.stringify({ tokens: { access_token: "a" } }))).toThrow(/grokcli login/));
  it("đủ token → trả nguyên", () => expect(parseGrokAuth(JSON.stringify(auth("x", 1))).tokens.refresh_token).toBe("r"));
});

describe("grokChat", () => {
  beforeEach(() => vi.stubEnv("GITHUB_ACTIONS", "true"));
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const now = new Date();
  // Token còn hạn xa — test không chạm tới nhánh làm mới token (đã test riêng ở grokNeedsRefresh).
  const freshAuthJson = JSON.stringify(auth(now.toISOString(), 36_000));
  const onRefresh = () => Promise.reject(new Error("không nên gọi onRefresh khi token còn hạn"));

  it("đọc output_text khi Responses API trả thành công", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ output_text: "Đối thủ nổi vì hook giây 0." }) }),
    );
    const text = await grokChat({ authJson: freshAuthJson, system: "s", prompt: "p", model: "grok-4.7", onRefresh });
    expect(text).toBe("Đối thủ nổi vì hook giây 0.");
  });

  it("không có output_text thì lần theo output[].content[].text", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ output: [{ type: "message", content: [{ type: "output_text", text: "từ content" }] }] }) }),
    );
    const text = await grokChat({ authJson: freshAuthJson, system: "s", prompt: "p", model: "grok-4.7", onRefresh });
    expect(text).toBe("từ content");
  });

  it("429 → QuotaExhaustedError (nơi gọi tự lùi sang AI dự phòng)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 429, json: async () => ({ error: "rate limited" }) }));
    await expect(grokChat({ authJson: freshAuthJson, system: "s", prompt: "p", model: "grok-4.7", onRefresh })).rejects.toBeInstanceOf(QuotaExhaustedError);
  });

  it("ok nhưng không có text nào → lỗi rõ ràng", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ output: [] }) }));
    await expect(grokChat({ authJson: freshAuthJson, system: "s", prompt: "p", model: "grok-4.7", onRefresh })).rejects.toThrow(/không trả nội dung/);
  });
});
