import { beforeEach, describe, expect, it, vi } from "vitest";

const { channelWatchMinutes, needsReconnect, channelOptions, insertValues, savedSnapshots } = vi.hoisted(() => ({
  channelWatchMinutes: vi.fn(),
  needsReconnect: vi.fn(async (channel: string) => channel === "__force-reconnect-true-in-test-only__"),
  channelOptions: vi.fn(async (keys: string[]) => keys.map((key) => ({ key, name: key, youtubeId: null }))),
  insertValues: vi.fn(),
  savedSnapshots: [] as unknown[],
}));

vi.mock("./youtube-analytics", () => ({ channelWatchMinutes: (channel: string, days: number) => channelWatchMinutes(channel, days) }));
vi.mock("./youtube", async () => {
  const actual = await vi.importActual<typeof import("./youtube")>("./youtube");
  return { ...actual, needsReconnect: (channel: string) => needsReconnect(channel) };
});
vi.mock("./channel-filter", () => ({ channelOptions: (keys: string[]) => channelOptions(keys) }));
vi.mock("@/db", () => ({
  db: () => ({
    select: () => ({ from: () => ({ where: async () => [] }) }),
    insert: () => ({
      values: (value: { value: unknown }) => {
        insertValues(value);
        savedSnapshots.push(value.value);
        return { onConflictDoUpdate: async () => {} };
      },
    }),
  }),
}));

beforeEach(() => {
  channelWatchMinutes.mockReset();
  needsReconnect.mockReset().mockResolvedValue(false);
  insertValues.mockReset();
  savedSnapshots.length = 0;
});

describe("syncMonetizationSnapshot", () => {
  it("lỗi 1 kênh không chặn kênh còn lại, và GHI LOG lý do lỗi thật (không nuốt im lặng)", async () => {
    channelWatchMinutes
      .mockRejectedValueOnce(new Error("YouTube API 500 nội bộ"))
      .mockResolvedValueOnce(240_000);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { syncMonetizationSnapshot } = await import("./monetization-snapshot");
    const result = await syncMonetizationSnapshot();
    expect(result).toContain("1 kênh lỗi");
    // Log cron chứa lý do THẬT (chuỗi kỹ thuật) — khác với "error" lưu vào snapshot (câu tiếng Việt cố định).
    expect(warn.mock.calls.some((call) => call.join(" ").includes("YouTube API 500 nội bộ"))).toBe(true);
    const saved = savedSnapshots.at(-1) as { channels: Record<string, { progress: unknown; error: string | null }> };
    expect(saved.channels["lich-su"].error).toBe("Chưa đọc được giờ xem — thử lại ở lượt đồng bộ sau.");
    expect(saved.channels["lich-su"].error).not.toContain("YouTube API 500");
    expect(saved.channels["chuyen-doi"].progress).toBeTruthy();
    warn.mockRestore();
  });

  it("thiếu quyền (YoutubeAuthError) → error tiếng Việt khác + reconnect true, vẫn log lý do thật", async () => {
    const { YoutubeAuthError } = await import("./youtube");
    channelWatchMinutes.mockRejectedValue(new YoutubeAuthError("Token YouTube đã hết hạn hoặc bị thu hồi"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { syncMonetizationSnapshot } = await import("./monetization-snapshot");
    await syncMonetizationSnapshot();
    const saved = savedSnapshots.at(-1) as { channels: Record<string, { reconnect: boolean; error: string | null }> };
    expect(saved.channels["lich-su"].reconnect).toBe(true);
    expect(saved.channels["lich-su"].error).toBe("Cần quyền YouTube Analytics — kết nối lại kênh.");
    expect(warn.mock.calls.some((call) => call.join(" ").includes("hết hạn hoặc bị thu hồi"))).toBe(true);
    warn.mockRestore();
  });
});
