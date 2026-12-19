import { beforeEach, describe, expect, it, vi } from "vitest";

const sourcesMock = vi.hoisted(() => ({
  channelOptions: vi.fn(), needsReconnect: vi.fn(), readMonetizationSnapshot: vi.fn(), withSubscribers: vi.fn(),
  readStatsSnapshot: vi.fn(), readVideoInsightsSnapshot: vi.fn(), readPublishedEpisodes: vi.fn(), readPublicationDiagnoses: vi.fn(),
}));

vi.mock("@/db", () => ({ db: vi.fn() }));
vi.mock("@/lib/channel-filter", () => ({ channelOptions: sourcesMock.channelOptions }));
vi.mock("@/lib/youtube", () => ({ needsReconnect: sourcesMock.needsReconnect }));
vi.mock("@/lib/monetization-snapshot", () => ({
  readMonetizationSnapshot: sourcesMock.readMonetizationSnapshot, withSubscribers: sourcesMock.withSubscribers, MONETIZATION_GOAL_SUBS: 1000,
}));
vi.mock("@/lib/youtube-stats", () => ({ readStatsSnapshot: sourcesMock.readStatsSnapshot }));
vi.mock("@/lib/video-insights-snapshot", () => ({ readVideoInsightsSnapshot: sourcesMock.readVideoInsightsSnapshot }));
vi.mock("./channel-page-episodes", () => ({ readPublishedEpisodes: sourcesMock.readPublishedEpisodes }));
vi.mock("./analyst-report", async () => {
  const actual = await vi.importActual<typeof import("./analyst-report")>("./analyst-report");
  return { ...actual, readPublicationDiagnoses: sourcesMock.readPublicationDiagnoses };
});

import { loadChannelPage } from "./channel-page-data";

const EPISODE = { id: 7, title: "Tập 7", channel: "chuyen-doi", long: "v1", url: null, short: null, meta: null, durationSec: 600, publishAt: new Date("2026-12-01T00:00:00Z") };

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  sourcesMock.channelOptions.mockResolvedValue([
    { key: "lich-su", name: "Sử Ký Kể Chuyện", youtubeId: "UC-su" }, { key: "chuyen-doi", name: "Chuyện Đời Lắng Đọng", youtubeId: "UC-doi" },
    { key: "main", name: "Kênh cũ", youtubeId: "UC-main" },
  ]);
  sourcesMock.needsReconnect.mockResolvedValue(false);
  sourcesMock.readMonetizationSnapshot.mockResolvedValue({ at: 1, channels: {} });
  sourcesMock.withSubscribers.mockImplementation(async (snapshot: unknown) => snapshot);
  sourcesMock.readStatsSnapshot.mockResolvedValue({ videos: { v1: { views: 10, likes: 0, comments: 0, at: 1 } }, channel: null });
  sourcesMock.readVideoInsightsSnapshot.mockResolvedValue({});
  sourcesMock.readPublishedEpisodes.mockResolvedValue([EPISODE]);
  sourcesMock.readPublicationDiagnoses.mockResolvedValue(new Map());
});

describe("loadChannelPage", () => {
  it("AC-11: mở trang không gọi YouTube bù số đăng ký; snapshot thiếu subscribers thì thẻ hiện như chưa có số", async () => {
    sourcesMock.readMonetizationSnapshot.mockResolvedValue({ at: 1, channels: { "chuyen-doi": { progress: null, reconnect: false, error: null } } });

    const model = await loadChannelPage();

    expect(sourcesMock.withSubscribers).not.toHaveBeenCalled();
    expect(model?.cards[0].subs).toBeNull();
  });

  it("AC-1: chỉ hai kênh đang chạy, theo thứ tự ACTIVE_CHANNELS", async () => {
    const model = await loadChannelPage();

    expect(model?.cards.map((card) => card.key)).toEqual(["chuyen-doi", "lich-su"]);
  });

  it("AC-8: đọc snapshot kiếm tiền lỗi → coi như rỗng, trang vẫn dựng", async () => {
    sourcesMock.readMonetizationSnapshot.mockRejectedValue(new Error("db down"));

    const model = await loadChannelPage();

    expect(model?.cards).toHaveLength(2);
    expect(model?.groups[0].rows).toHaveLength(1);
  });

  it("AC-8: đọc nhận định lỗi → bỏ nhận định, bảng vẫn hiện", async () => {
    sourcesMock.readPublicationDiagnoses.mockRejectedValue(new Error("crew_jobs down"));

    const model = await loadChannelPage();

    expect(model?.groups[0].rows[0].insight).toBeNull();
  });

  it("AC-8: một kênh đọc needsReconnect lỗi → coi như không cờ mất kết nối, cả hai thẻ vẫn dựng", async () => {
    sourcesMock.needsReconnect.mockImplementation(async (key: string) => {
      if (key === "lich-su") throw new Error("db");
      return false;
    });

    const model = await loadChannelPage();

    expect(model?.cards).toHaveLength(2);
    expect(model?.connections.map((connection) => connection.needsConnection)).toEqual([false, false]);
  });

  it("AC-7: đọc danh sách video lỗi → trả null và ghi lỗi gốc vào console.error", async () => {
    const failure = new Error("connection refused 10.0.0.1");
    sourcesMock.readPublishedEpisodes.mockRejectedValue(failure);

    expect(await loadChannelPage()).toBeNull();
    expect(console.error).toHaveBeenCalledWith(expect.any(String), failure);
  });

  it("không hỏi nhận định khi không có bản đăng nào", async () => {
    sourcesMock.readPublishedEpisodes.mockResolvedValue([]);

    await loadChannelPage();

    expect(sourcesMock.readPublicationDiagnoses).toHaveBeenCalledWith([]);
  });
});
