import { describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("./youtube", () => ({
  MAIN_CHANNEL: "main",
  isChannelKey: (ch: string) => /^[a-z0-9-]{1,24}$/.test(ch),
  listYoutubeChannels: async () => [
    { key: "main", auth: { channel: "Thôn Phệ Audio", channelId: "UC1" } },
    { key: "lich-su", auth: { channel: "Sử Ký Kể Chuyện", channelId: "UC2" } },
  ],
}));

import { channelOptions, HIDDEN_CHANNELS, parseViewChannel } from "./channel-filter";

describe("kênh ẩn", () => {
  it("main nằm trong HIDDEN_CHANNELS", () => {
    expect(HIDDEN_CHANNELS.has("main")).toBe(true);
  });

  it("bộ chọn không có main dù đã kết nối hoặc có bộ truyện", async () => {
    const keys = (await channelOptions(["main", "lich-su"])).map((o) => o.key);
    expect(keys).toEqual(["lich-su"]);
  });

  it("cookie main → null (tất cả); kênh khác giữ nguyên", () => {
    expect(parseViewChannel("main")).toBeNull();
    expect(parseViewChannel("lich-su")).toBe("lich-su");
    expect(parseViewChannel("all")).toBeNull();
    expect(parseViewChannel(undefined)).toBeNull();
    expect(parseViewChannel("Bad Key!")).toBeNull();
  });
});
