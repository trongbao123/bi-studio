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

import { channelName, channelOptions, HIDDEN_CHANNELS, parseViewChannel } from "./channel-filter";

describe("kênh gốc hiện lại trên web (chủ kênh 12/12/2026 — làm kênh phim tu tiên)", () => {
  it("không còn kênh nào bị ẩn", () => {
    expect(HIDDEN_CHANNELS.size).toBe(0);
  });

  it("bộ chọn có kênh gốc, tên lấy theo YouTube", async () => {
    const options = await channelOptions(["main", "lich-su"]);
    expect(options.map((o) => o.key)).toEqual(["main", "lich-su"]);
    expect(options[0].name).toBe("Thôn Phệ Audio");
  });

  it("cookie main → chọn kênh gốc; all/rỗng/sai khoá → null", () => {
    expect(parseViewChannel("main")).toBe("main");
    expect(parseViewChannel("lich-su")).toBe("lich-su");
    expect(parseViewChannel("all")).toBeNull();
    expect(parseViewChannel(undefined)).toBeNull();
    expect(parseViewChannel("Bad Key!")).toBeNull();
  });

  it("kênh gốc đổi tên trên YouTube thì web hiện tên mới", () => {
    expect(channelName("main", "Thôn Phệ Studio")).toBe("Thôn Phệ Studio");
    expect(channelName("main")).toBe("Thôn Phệ Audio");
  });
});
