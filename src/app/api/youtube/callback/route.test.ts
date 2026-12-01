import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", async () => {
  const actual = await vi.importActual<typeof import("next/server")>("next/server");
  return { ...actual, after: (fn: () => unknown) => fn() };
});
vi.mock("@/lib/secrets", () => ({ loadSecrets: async () => {} }));
vi.mock("@/lib/websub", () => ({ ensureWebsub: async () => {} }));
vi.mock("@/lib/channel", () => ({ CHANNEL_ID: "UC_MAIN" }));
vi.mock("@/lib/channel-profile", () => ({ titleMatches: () => true }));

const exchangeCode = vi.fn(async (code: string, redirect: string) => ({ refreshToken: `r-${code}-${redirect}`, channel: "Sử Ký Kể Chuyện", channelId: "UC_LS", connectedAt: "x" }));
const saveYoutubeAuth = vi.fn(async (auth: unknown, ch: string) => void [auth, ch]);
const clearNeedsReconnect = vi.fn(async (ch: string) => void ch);
vi.mock("@/lib/youtube", () => ({
  exchangeCode: (code: string, redirect: string) => exchangeCode(code, redirect),
  isChannelKey: (ch: string) => /^[a-z0-9-]{1,24}$/.test(ch),
  listYoutubeChannels: async () => [],
  MAIN_CHANNEL: "main",
  redirectUri: (origin: string) => `${origin}/api/youtube/callback`,
  saveYoutubeAuth: (auth: unknown, ch: string) => saveYoutubeAuth(auth, ch),
  clearNeedsReconnect: (ch: string) => clearNeedsReconnect(ch),
}));

const { NextRequest } = await import("next/server");
const { GET } = await import("./route");

describe("callback YouTube", () => {
  // Các mock (exchangeCode/saveYoutubeAuth/clearNeedsReconnect) chia sẻ giữa các "it" — không xoá lịch gọi thì
  // test sau thấy lịch gọi của test trước (vd "không gọi X" bị dương giả vì X đã gọi ở test trước, không phải test này).
  beforeEach(() => vi.clearAllMocks());

  it("kết nối xong (token mới xin đủ scope) thì xoá cờ needsReconnect của đúng kênh", async () => {
    const request = new NextRequest("https://app.example.com/api/youtube/callback?code=abc&state=s1.lich-su", {
      headers: { cookie: "yt_oauth_state=s1.lich-su" },
    });
    const response = await GET(request);
    expect(saveYoutubeAuth).toHaveBeenCalledWith(expect.objectContaining({ channelId: "UC_LS" }), "lich-su");
    expect(clearNeedsReconnect).toHaveBeenCalledWith("lich-su");
    expect(response.headers.get("location")).toContain("youtube=connected");
  });

  it("thiếu code/state → redirect lỗi, không gọi exchangeCode/saveYoutubeAuth/clearNeedsReconnect", async () => {
    const request = new NextRequest("https://app.example.com/api/youtube/callback", {});
    const response = await GET(request);
    expect(response.headers.get("location")).toContain("youtube=error");
    expect(exchangeCode).not.toHaveBeenCalled();
    expect(clearNeedsReconnect).not.toHaveBeenCalled();
  });
});
