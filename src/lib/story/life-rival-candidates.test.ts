import { describe, expect, it } from "vitest";
import { parseRivalSeedChannels, parseRivalSeedVideos, rankRivalVideos, rivalChannelListingUrl, selectRivalShortlist, type RivalCandidate } from "./life-rival-candidates";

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

describe("LIFE-NARRATION lọc ngách tuổi già khi gom đối thủ", () => {
  const titled = (id: string, title: string, views: number, channelId = "UCfake00000000000000000A"): RivalCandidate => ({ ...candidate(id, views, 90, channelId), title });

  it("giữ tiêu đề đúng ngách, bỏ ngôn tình, thiếu nhi, ru ngủ, hình sự và video không nhắc gì tới ngách", () => {
    const candidates = [
      titled("ok1", "Mẹ Già Giả Ốm Thử Lòng Con Thử Lòng Con Dâu: Khi Tờ Sổ Đỏ Lật Tẩy", 900),
      titled("ok2", "VỀ GIÀ GIỮ NHÀ CHO MÌNH - Truyện Đời Mẫu", 800),
      titled("sleep", "Đọc Truyện Đêm Khuya Nghe Là Ngủ", 700),
      titled("village", "Truyện Làng Xóm Ngày Xưa", 600),
      titled("kid", "Bé 6 Tuổi Dũng Cảm Cứu Trung Úy", 500),
      titled("love", "Ngôn tình: Ngày Đau Thương Nhất Của Mẹ Chồng", 400),
      titled("crime", "Vụ án hình sự: con trai giết mẹ", 300),
    ];
    const shortlist = selectRivalShortlist({ candidates, ownChannelIds: [], limit: 10 });

    expect(shortlist.map(item => item.id)).toEqual(["ok1", "ok2"]);
  });

  it("video khai báo ở file seed luôn được xét dù ngắn, lạc tiêu đề hay vượt giới hạn", () => {
    const pinned = [{ ...titled("seed1", "Tiêu đề lạ không có từ khoá", 10), durationSeconds: 20 * MINUTE }];
    const candidates = [titled("a", "Mẹ chồng và con dâu", 900), titled("b", "Ông cụ lương hưu", 800)];
    const shortlist = selectRivalShortlist({ candidates, ownChannelIds: [], pinned, limit: 1 });

    expect(shortlist.map(item => item.id)).toEqual(["seed1", "a"]);
  });

  it("video của kênh đối thủ đứng trước video tìm kiếm dù ít view hơn", () => {
    const candidates = [titled("search", "Mẹ chồng con dâu", 900, "UCother"), titled("rival", "Mẹ chồng con dâu", 100, "UCrival")];
    const shortlist = selectRivalShortlist({ candidates, ownChannelIds: [], rivalChannelIds: ["UCrival"], limit: 2 });

    expect(shortlist.map(item => item.id)).toEqual(["rival", "search"]);
  });

  it("đọc video seed: id, kênh, view, thời lượng, tiêu đề; dòng hỏng bị bỏ", () => {
    const text = [
      "seedVidAAA1|Kênh Mẫu Một|https://www.youtube.com/channel/UCfake00000000000000000B|533000|1:27:00|20260601|Bà Về Quê Mấy Hôm, Con Dâu Thay Khoá Cửa",
      "seedVidBBB2|Kênh Mẫu Hai|https://www.youtube.com/channel/UCfake00000000000000000C|919000|1:59:00|20260701|Mẹ Già Giả Ốm Thử Lòng Con",
      "dòng hỏng",
    ].join("\n");

    expect(parseRivalSeedVideos(text)).toEqual([
      { id: "seedVidAAA1", channelId: "UCfake00000000000000000B", views: 533000, durationSeconds: 5220, title: "Bà Về Quê Mấy Hôm, Con Dâu Thay Khoá Cửa" },
      { id: "seedVidBBB2", channelId: "UCfake00000000000000000C", views: 919000, durationSeconds: 7140, title: "Mẹ Già Giả Ốm Thử Lòng Con" },
    ]);
  });

  it("trang kênh quét theo tab phổ biến nhất, không chỉ video mới nhất (video cũ nhiều view không rơi khỏi cửa sổ)", () => {
    expect(rivalChannelListingUrl("UCabc")).toBe("https://www.youtube.com/channel/UCabc/videos?view=0&sort=p");
  });
});
