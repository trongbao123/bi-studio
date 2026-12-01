import { describe, expect, it } from "vitest";
import { grokNeedsRefresh, parseGrokAuth, type GrokAuth } from "./grok";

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
