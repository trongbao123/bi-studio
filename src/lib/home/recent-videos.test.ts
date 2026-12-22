import { describe, expect, it } from "vitest";
import { KpiTone } from "./enums/KpiTone.enum";
import { buildRecentVideoRows, publishedCoverUrlOf, type RecentVideoSource } from "./recent-videos";

const SOURCE: RecentVideoSource = {
  videoId: 7, chapterNo: 37, title: "Chồng dắt bạn về nhà", channel: "chuyen-doi", channelLabel: "Chuyện Đời Lắng Đọng", youtubeVideoId: "yt1",
  publishAt: new Date("2026-12-19T12:00:00Z"), isScheduled: false, cover: null,
};

describe("buildRecentVideoRows", () => {
  it("AC-12: gộp lượt xem yt_stats, CTR và giữ chân từ insights theo id YouTube, tô màu theo ngưỡng", () => {
    const rows = buildRecentVideoRows([SOURCE], { yt1: { views: 3480 } }, { yt1: { ctr: 4.2, min2: 33 } });

    expect(rows[0]).toMatchObject({ views: 3480, ctr: 4.2, ctrTone: KpiTone.Good, min2: 33, min2Tone: KpiTone.Low, statusText: "Đã đăng" });
  });

  it("AC-12: thiếu số thì null và trung tính, không điền 0", () => {
    const rows = buildRecentVideoRows([SOURCE], {}, {});

    expect(rows[0]).toMatchObject({ views: null, ctr: null, min2: null, ctrTone: KpiTone.Neutral, min2Tone: KpiTone.Neutral });
  });

  it("AC-12: video hẹn giờ ghi 'Hẹn giờ'; ngày đăng theo giờ VN d/m", () => {
    const rows = buildRecentVideoRows([{ ...SOURCE, isScheduled: true, youtubeVideoId: null }], {}, {});

    expect(rows[0]).toMatchObject({ statusText: "Hẹn giờ", dateText: "19/12" });
  });

  it("AC-12: giữ nguyên thứ tự đầu vào và id dòng có tiền tố vid-", () => {
    const rows = buildRecentVideoRows([SOURCE, { ...SOURCE, videoId: 8 }], {}, {});

    expect(rows.map((row) => row.key)).toEqual(["vid-7", "vid-8"]);
  });
});

describe("publishedCoverUrlOf", () => {
  it("AC-6 [YC-1]: video đã lên YouTube mà chưa có ảnh bìa asset thì dùng ảnh YouTube, không rơi về ô chữ", () => {
    expect(publishedCoverUrlOf({ videoId: 7, cover: null, youtubeVideoId: "yt1" })).toBe("https://i.ytimg.com/vi/yt1/mqdefault.jpg");
  });

  it("AC-6 [YC-1]: video đã lên YouTube thì ưu tiên ảnh YouTube dù có thumbnail.jpg trong asset", () => {
    const url = publishedCoverUrlOf({ videoId: 7, cover: { file: "thumbnail.jpg", version: 3 }, youtubeVideoId: "yt1" });

    expect(url).toBe("https://i.ytimg.com/vi/yt1/mqdefault.jpg");
  });

  it("AC-6 [YC-1]: video chưa lên YouTube dùng thumbnail.jpg của asset", () => {
    const url = publishedCoverUrlOf({ videoId: 7, cover: { file: "thumbnail.jpg", version: 3 }, youtubeVideoId: null });

    expect(url).toBe("/api/videos/7/thumbnail.jpg?v=3");
  });

  it("AC-6 [YC-1]: bìa chỉ là ảnh cảnh mà video đã có ảnh YouTube thì dùng ảnh YouTube", () => {
    const url = publishedCoverUrlOf({ videoId: 7, cover: { file: "long-img-0.jpg", version: 3 }, youtubeVideoId: "yt1" });

    expect(url).toBe("https://i.ytimg.com/vi/yt1/mqdefault.jpg");
  });

  it("AC-6 [YC-1]: chưa lên YouTube thì dùng ảnh cảnh; không có gì thì null để hiện ô chữ", () => {
    expect(publishedCoverUrlOf({ videoId: 7, cover: { file: "long-img-0.jpg", version: 3 }, youtubeVideoId: null })).toBe("/api/videos/7/long-img-0.jpg?v=3");
    expect(publishedCoverUrlOf({ videoId: 7, cover: null, youtubeVideoId: null })).toBeNull();
  });

  it("AC-6 [YC-1]: bảng video gần đây hiện ảnh YouTube cho video đã đăng", () => {
    const rows = buildRecentVideoRows([SOURCE], {}, {});

    expect(rows[0].coverUrl).toBe("https://i.ytimg.com/vi/yt1/mqdefault.jpg");
  });
});
