import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { KpiTone } from "@/lib/home/enums/KpiTone.enum";
import { ScoreTone } from "@/lib/home/enums/ScoreTone.enum";
import type { RecentVideoRow } from "@/lib/home/recent-videos";
import type { WritingStory } from "@/lib/home/story-card-model";
import { RecentVideosView, RecentVideosError } from "./recent-videos-view";
import { WritingStoriesView, WritingStoriesError } from "./writing-stories-view";

const ROW: RecentVideoRow = {
  key: "vid-7", title: "Ch.37: Chồng dắt bạn về nhà", channel: "chuyen-doi", channelName: "Chuyện Đời Lắng Đọng", dateText: "19/12", views: 3480, viewsText: "3.480",
  ctr: 4.2, ctrText: "4,2%", ctrTone: KpiTone.Good, min2: 33, min2Text: "33%", min2Tone: KpiTone.Low, statusText: "Đã đăng", isPublished: true, href: "/videos/7",
  thumbText: "CHỒNG DẮT BẠN", coverUrl: null,
};
const STORY: WritingStory = {
  key: "story-4", chapterNo: 41, title: "Ch.41: Cô giáo về hưu", channel: "chuyen-doi", channelName: "Chuyện Đời Lắng Đọng", stateLabel: "Đang viết", words: 9800, targetWords: 17000,
  percent: 58, wordsText: "9.800/17.000 từ", outlineScore: null, href: "/chapters/4",
};

describe("RecentVideosView", () => {
  it("AC-12: cột Video, Lượt xem, CTR, P2, Trạng thái; mỗi ô số có màu ngưỡng", () => {
    const html = renderToStaticMarkup(createElement(RecentVideosView, { rows: [ROW], channelFilter: null }));

    for (const heading of ["Video", "Lượt xem", "CTR", "P2", "Trạng thái"]) {
      expect(html).toContain(`>${heading}<`);
    }
    expect(html).toMatch(/data-tone="good"[^>]*>4,2%/);
    expect(html).toMatch(/data-tone="low"[^>]*>33%/);
    expect(html).toContain("3.480");
    expect(html).toContain("Chuyện Đời Lắng Đọng · 19/12");
    expect(html).toContain('href="/videos/7"');
  });

  it("AC-12: chân bảng giải thích ngưỡng xanh/vàng bằng số lấy từ constant", () => {
    const html = renderToStaticMarkup(createElement(RecentVideosView, { rows: [ROW], channelFilter: null }));

    expect(html).toContain("CTR từ 4,0%");
    expect(html).toContain("P2 (giữ chân phút 2) từ 45%");
    expect(html).toContain("dưới 3,0%");
    expect(html).toContain("dưới 35%");
  });

  it("AC-12: số thiếu hiện — chứ không phải 0; cột số có class riêng để ẩn dưới 1024px", () => {
    const html = renderToStaticMarkup(createElement(RecentVideosView, { rows: [{ ...ROW, views: null, viewsText: "—", ctrText: "—", ctrTone: KpiTone.Neutral }], channelFilter: null }));

    expect(html).toContain(">—<");
    expect(html).toContain("ui-col-metric");
  });

  it("AC-18: không có video → trạng thái trống; lỗi → role=alert", () => {
    expect(renderToStaticMarkup(createElement(RecentVideosView, { rows: [], channelFilter: null }))).toContain("Chưa có video");
    expect(renderToStaticMarkup(createElement(RecentVideosError))).toContain('role="alert"');
  });
});

describe("WritingStoriesView", () => {
  it("AC-13: thanh từ/mục tiêu, tiêu đề, kênh, chip trạng thái", () => {
    const html = renderToStaticMarkup(createElement(WritingStoriesView, { stories: [STORY] }));

    expect(html).toContain("Ch.41: Cô giáo về hưu");
    expect(html).toContain("9.800/17.000 từ");
    expect(html).toContain('aria-valuenow="58"');
    expect(html).toContain("Đang viết");
  });

  it("AC-13: chưa có chữ thì hiện điểm dàn ý thay thanh", () => {
    const outline = { label: "Dàn ý", value: 82, tone: ScoreTone.Ok, verdict: "Đạt" };
    const html = renderToStaticMarkup(createElement(WritingStoriesView, { stories: [{ ...STORY, words: 0, percent: null, wordsText: null, outlineScore: outline }] }));

    expect(html).not.toContain("progressbar");
    expect(html).toContain("82");
    expect(html).toContain("Dàn ý");
  });

  it("AC-18: không có truyện đang viết → trạng thái trống có 'Viết truyện mới'; lỗi → role=alert", () => {
    const empty = renderToStaticMarkup(createElement(WritingStoriesView, { stories: [] }));

    expect(empty).toContain("Chưa có truyện nào đang viết");
    expect(empty).toContain('href="/series/new"');
    expect(renderToStaticMarkup(createElement(WritingStoriesError))).toContain('role="alert"');
  });
});
