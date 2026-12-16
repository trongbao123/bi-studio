import { describe, expect, it } from "vitest";
import { parseRivalSeedChannels, rankRivalVideos, selectRivalShortlist, type RivalCandidate } from "./life-rival-candidates";

const MINUTE = 60;
const NOW = new Date("2026-12-16T00:00:00Z");

function candidate(id: string, views: number, minutes: number, channelId = "UCfake00000000000000000A"): RivalCandidate {
  return { id, channelId, views, durationSeconds: minutes * MINUTE };
}

describe("LIFE-RIVAL-FEED AC-3 chọn video gom", () => {
  it("bỏ video ngắn hơn 60 phút, kênh của mình và trùng id; xếp theo view, cắt theo giới hạn", () => {
    const candidates = [candidate("v1", 100, 90), candidate("v2", 900, 59), candidate("v3", 500, 61), candidate("v1", 100, 90), candidate("v4", 800, 120, "UCown"), candidate("v5", 300, 60)];
    const shortlist = selectRivalShortlist({ candidates, ownChannelIds: ["UCown"], limit: 2 });

    expect(shortlist.map(item => item.id)).toEqual(["v3", "v5"]);
  });

  it("ưu tiên video đăng trong 12 tháng, rồi theo view", () => {
    const videos = [
      { id: "old-hot", views: 900, uploadedOn: "2025-06-01" },
      { id: "new-low", views: 100, uploadedOn: "2026-10-01" },
      { id: "new-high", views: 400, uploadedOn: "2026-01-20" },
      { id: "old-low", views: 50, uploadedOn: "2024-01-01" },
    ];
    const ranked = rankRivalVideos({ videos, now: NOW, count: 3 });

    expect(ranked.map(item => item.id)).toEqual(["new-high", "new-low", "old-hot"]);
  });

  it("đọc danh sách kênh từ file seed nhiều dòng, bỏ trùng", () => {
    const text = [
      "AAAAAAAAAAA|Kênh Một|https://www.youtube.com/channel/UCfakeChannelOne0000000|1|1:00:00|20260101|Tiêu đề",
      "BBBBBBBBBBB|Kênh Một|https://www.youtube.com/channel/UCfakeChannelOne0000000|2|1:00:00|20260101|Tiêu đề hai",
      "CCCCCCCCCCC|Kênh Hai|https://www.youtube.com/channel/UCfakeChannelTwo0000000|3|1:00:00|20260101|Tiêu đề ba",
      "dòng hỏng", "",
    ].join("\n");

    expect(parseRivalSeedChannels(text)).toEqual([
      { channelId: "UCfakeChannelOne0000000", name: "Kênh Một" },
      { channelId: "UCfakeChannelTwo0000000", name: "Kênh Hai" },
    ]);
  });
});
