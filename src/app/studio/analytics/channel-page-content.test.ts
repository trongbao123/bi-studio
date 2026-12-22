import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/db", () => ({ db: vi.fn() }));

import { ChannelPageContent } from "./channel-page-content";
import { buildChannelPageModel, type ChannelPageSources, type EpisodeRow } from "./channel-page-model";

const NOW_MS = Date.parse("2026-12-19T00:00:00Z");

/**
 * Markup cả trang từ nguồn mẫu.
 * @param patch - phần nguồn cần đổi
 * @returns HTML tĩnh
 */
function pageMarkup(patch: Partial<ChannelPageSources>): string {
  const model = buildChannelPageModel({
    channels: [{ key: "chuyen-doi", name: "Chuyện Đời Lắng Đọng", youtubeId: "UC-doi" }, { key: "lich-su", name: "Sử Ký Kể Chuyện", youtubeId: null }],
    reconnectKeys: [], goals: { hours: 4000, subs: 1000 }, nowMs: NOW_MS, snapshot: { at: null, channels: {} }, stats: {}, insights: {},
    episodes: [{ id: 7, title: "Tập 7", channel: "lich-su", long: "v1", url: null, short: null, meta: null, durationSec: 600, publishAt: new Date("2026-12-01T00:00:00Z") }],
    diagnoses: new Map(), ...patch,
  });

  return renderToStaticMarkup(createElement(ChannelPageContent, { model, reelPlays: null, selectedReelId: null }));
}

describe("ChannelPageContent", () => {
  const markup = pageMarkup({});

  it("AC-14: nút Xem xu hướng thị trường tới /trends nằm đầu trang, trước thẻ kênh", () => {
    expect(markup).toContain('href="/trends"');
    expect(markup).toContain("Xem xu hướng thị trường");
    expect(markup.indexOf("Xem xu hướng thị trường")).toBeLessThan(markup.indexOf("Hai kênh của bạn"));
  });

  it("phụ đề trang như mockup, ngay dưới tiêu đề và trước thẻ kênh", () => {
    expect(markup).toContain("Hai kênh đang chạy so với mốc bật kiếm tiền.");
    expect(markup.indexOf("Hai kênh đang chạy so với mốc")).toBeLessThan(markup.indexOf("Hai kênh của bạn"));
  });

  it("AC-14: dải Kênh đã kết nối ở cuối trang, kênh chưa nối có nút kết nối", () => {
    expect(markup).toContain("Kênh đã kết nối");
    expect(markup.indexOf("Kênh đã kết nối")).toBeGreaterThan(markup.indexOf("Video đã đăng"));
    expect(markup).toContain('href="/api/youtube/connect?channel=lich-su"');
  });

  it("AC-13: liên kết dải Kênh đã kết nối cao tối thiểu 40px; desktop xếp hàng ngang, mobile xếp dọc", () => {
    const strip = markup.slice(markup.indexOf('aria-label="Kênh đã kết nối"'));
    const connectLink = strip.match(/<a class="([^"]*)" href="\/api\/youtube\/connect[^>]*>/);

    expect(connectLink?.[1]).toMatch(/inline-flex/);
    expect(connectLink?.[1]).toMatch(/min-h-10/);
    expect(strip).toMatch(/<ul class="[^"]*md:flex-row/);
  });

  it("thứ tự trang: thẻ kênh rồi bảng video; Facebook Reels của kênh lịch sử nằm cuối", () => {
    expect(markup.indexOf("Hai kênh của bạn")).toBeLessThan(markup.indexOf("Video đã đăng"));
    expect(markup).toContain("Facebook Reels (0)");
  });

  it("AC-5: không chữ kỹ thuật, không cỡ chữ dưới 14px", () => {
    expect(markup).not.toMatch(/snapshot|vidiq|retention/i);
    expect(markup).not.toMatch(/text-xs|text-\[(?:[0-9]|1[0-3])px\]/);
  });

  it("AC-11: dòng kênh đã kết nối cho xuống hàng, tên co được, nút không xuống dòng chữ", () => {
    const strip = markup.slice(markup.indexOf('aria-label="Kênh đã kết nối"'));
    const row = strip.match(/<li class="([^"]*)"/);
    const connectLink = strip.match(/<a class="([^"]*)" href="\/api\/youtube\/connect/);

    expect(row?.[1]).toContain("flex-wrap");
    expect(strip).toMatch(/<span class="[^"]*min-w-0[^"]*">Chuyện Đời Lắng Đọng/);
    expect(connectLink?.[1]).toContain("whitespace-nowrap");
  });

  it("AC-11: liên kết Xem lượt phát và Mở Reel không gãy dòng", () => {
    const meta = { companionShort: { clips: [{ title: "Clip", facebookReel: { id: "123" } }] } } as unknown as EpisodeRow["meta"];
    const withReel = pageMarkup({ episodes: [{ id: 7, title: "Tập 7", channel: "lich-su", long: "v1", url: null, short: null, meta, durationSec: 600, publishAt: new Date("2026-12-01T00:00:00Z") }] });
    const links = [...withReel.matchAll(/<a class="([^"]*)" href="[^"]*">(Xem lượt phát|Mở Reel)</g)];

    expect(links).toHaveLength(2);
    expect(links.every(link => link[1].includes("whitespace-nowrap"))).toBe(true);
  });
});
