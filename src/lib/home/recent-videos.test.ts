import { describe, expect, it } from "vitest";
import { KpiTone } from "./enums/KpiTone.enum";
import { NOW } from "./__tests__/fixtures";
import { buildRecentVideoRows, type RecentVideoSource } from "./recent-videos";

const SOURCE: RecentVideoSource = {
  videoId: 7, chapterNo: 37, title: "Chồng dắt bạn về nhà", channel: "chuyen-doi", channelLabel: "Chuyện Đời Lắng Đọng", youtubeVideoId: "yt1",
  publishAt: new Date("2026-12-19T12:00:00Z"), isScheduled: false, cover: null,
};

describe("buildRecentVideoRows", () => {
  it("AC-12: gộp lượt xem yt_stats, CTR và giữ chân từ insights theo id YouTube, tô màu theo ngưỡng", () => {
    const rows = buildRecentVideoRows([SOURCE], { yt1: { views: 3480 } }, { yt1: { ctr: 4.2, min2: 33 } }, NOW);

    expect(rows[0]).toMatchObject({ views: 3480, ctr: 4.2, ctrTone: KpiTone.Good, min2: 33, min2Tone: KpiTone.Low, statusText: "Đã đăng" });
  });

  it("AC-12: thiếu số thì null và trung tính, không điền 0", () => {
    const rows = buildRecentVideoRows([SOURCE], {}, {}, NOW);

    expect(rows[0]).toMatchObject({ views: null, ctr: null, min2: null, ctrTone: KpiTone.Neutral, min2Tone: KpiTone.Neutral });
  });

  it("AC-12: video hẹn giờ ghi 'Hẹn giờ'; ngày đăng theo giờ VN d/m", () => {
    const rows = buildRecentVideoRows([{ ...SOURCE, isScheduled: true, youtubeVideoId: null }], {}, {}, NOW);

    expect(rows[0]).toMatchObject({ statusText: "Hẹn giờ", dateText: "19/12" });
  });

  it("AC-12: giữ nguyên thứ tự đầu vào và id dòng có tiền tố vid-", () => {
    const rows = buildRecentVideoRows([SOURCE, { ...SOURCE, videoId: 8 }], {}, {}, NOW);

    expect(rows.map((row) => row.key)).toEqual(["vid-7", "vid-8"]);
  });
});
