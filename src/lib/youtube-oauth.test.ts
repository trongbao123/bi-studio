import { describe, expect, it } from "vitest";
import { oauthRedirectTarget, redirectUri } from "./youtube";

const PINNED = "https://ma-ton-studio.vercel.app";

describe("oauthRedirectTarget", () => {
  it("origin khác bị chuyển sang origin ghim, giữ path + query", () => {
    const url = new URL("https://bi-studio.vercel.app/api/youtube/connect?channel=lich-su");
    expect(oauthRedirectTarget(url, PINNED)).toBe(`${PINNED}/api/youtube/connect?channel=lich-su`);
  });

  it("đã đúng origin ghim → không chuyển", () => {
    expect(oauthRedirectTarget(new URL(`${PINNED}/api/youtube/connect`), PINNED)).toBeNull();
  });

  it("localhost không chuyển (dev)", () => {
    expect(oauthRedirectTarget(new URL("http://localhost:3000/api/youtube/connect"), PINNED)).toBeNull();
    expect(oauthRedirectTarget(new URL("http://127.0.0.1:3000/api/youtube/connect"), PINNED)).toBeNull();
  });

  it("không open redirect: đích luôn bắt đầu bằng origin ghim dù query/path chứa URL ngoài", () => {
    const url = new URL("https://evil.example/api/youtube/connect?next=https://evil.example&channel=//evil.example");
    expect(oauthRedirectTarget(url, PINNED)?.startsWith(`${PINNED}/`)).toBe(true);
    expect(new URL(oauthRedirectTarget(new URL("https://x.vercel.app//evil.example/a"), PINNED)!).origin).toBe(PINNED);
  });
});

describe("redirectUri", () => {
  it("production dùng origin ghim, localhost giữ origin gốc", () => {
    expect(redirectUri("https://bi-studio.vercel.app", PINNED)).toBe(`${PINNED}/api/youtube/callback`);
    expect(redirectUri("http://localhost:3000", PINNED)).toBe("http://localhost:3000/api/youtube/callback");
  });
});
