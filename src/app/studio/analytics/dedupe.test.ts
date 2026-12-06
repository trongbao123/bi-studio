import { describe, expect, it } from "vitest";
import { dedupePublicationsByVideoId } from "./dedupe";

describe("dedupePublicationsByVideoId", () => {
  it("giữ dòng có episodeId lớn nhất khi 2 dòng cùng youtubeVideoId", () => {
    const rows = [
      { id: "yt-1", episodeId: 10, views: 100 },
      { id: "yt-1", episodeId: 42, views: 999 },
    ];
    expect(dedupePublicationsByVideoId(rows)).toEqual([{ id: "yt-1", episodeId: 42, views: 999 }]);
  });

  it("giữ nguyên thứ tự xuất hiện lần đầu, không phụ thuộc thứ tự dữ liệu trùng", () => {
    const rows = [
      { id: "yt-1", episodeId: 42, views: 999 },
      { id: "yt-2", episodeId: 5, views: 10 },
      { id: "yt-1", episodeId: 10, views: 100 },
    ];
    expect(dedupePublicationsByVideoId(rows)).toEqual([
      { id: "yt-1", episodeId: 42, views: 999 },
      { id: "yt-2", episodeId: 5, views: 10 },
    ]);
  });

  it("không có trùng thì trả nguyên danh sách", () => {
    const rows = [{ id: "yt-1", episodeId: 1 }, { id: "yt-2", episodeId: 2 }];
    expect(dedupePublicationsByVideoId(rows)).toEqual(rows);
  });

  it("danh sách rỗng trả mảng rỗng", () => {
    expect(dedupePublicationsByVideoId([])).toEqual([]);
  });
});
