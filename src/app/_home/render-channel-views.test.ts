import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DeltaDirection } from "@/lib/home/enums/DeltaDirection.enum";
import { KpiTone } from "@/lib/home/enums/KpiTone.enum";
import type { ChannelCardModel } from "@/lib/home/channel-card-model";
import type { RenderCardModel } from "@/lib/home/render-card-model";
import { ChannelCardView, ChannelCardError } from "./channel-card";
import { RenderCardError, RenderCardView } from "./render-card";

const IDLE: RenderCardModel = { isIdle: true, pct: null, stepText: null, queued: 0, chapterNo: null, title: null, channel: null, videoHref: null, queueHref: "/studio/monitor", web: null };
const BUSY: RenderCardModel = {
  isIdle: false, pct: 58, stepText: "Dựng clip", queued: 2, chapterNo: 39, title: "Gian bếp", channel: "chuyen-doi", videoHref: "/videos/12", queueHref: "/studio/monitor",
  web: { done: 12, total: 36, percent: 33, chapterNo: 8, title: "Quảng Trị", channel: "lich-su" },
};
const CARD: ChannelCardModel = {
  key: "chuyen-doi", name: "Chuyện Đời Lắng Đọng", hasData: true, viewsText: "3.482", weekDelta: { direction: DeltaDirection.Up, text: "▲ 12%" },
  spark: { solidPath: "M0 10L5 5", dashedPath: "M5 5L9 4", areaPath: "M0 10Z", width: 280, height: 48 }, ctrText: "4,2%", ctrTone: KpiTone.Good, min2Text: "33%", min2Tone: KpiTone.Low,
  hoursPercent: 25, hoursText: "1.000 / 4.000", subsPercent: 25, subsText: "250 / 1.000", nextText: "Hôm nay 21:00",
  last: { chapterNo: 36, title: "Sổ đỏ", viewsText: "3.480", thumbText: "SỔ ĐỎ", coverUrl: null }, reconnectHref: null,
};

describe("RenderCardView", () => {
  it("AC-10: máy rảnh hiện 'Máy rảnh' và vẫn có link hàng chờ", () => {
    const html = renderToStaticMarkup(createElement(RenderCardView, { model: IDLE }));

    expect(html).toContain("Máy rảnh");
    expect(html).toContain('href="/studio/monitor"');
  });

  it("AC-10: đang dựng hiện chương, %, bước, hàng chờ và tiến độ vẽ ảnh web x/y", () => {
    const html = renderToStaticMarkup(createElement(RenderCardView, { model: BUSY }));

    expect(html).toContain("Ch.39");
    expect(html).toContain("58%");
    expect(html).toContain("Dựng clip");
    expect(html).toContain("Hàng chờ 2");
    expect(html).toContain("12/36");
    expect(html).toContain("Chờ vẽ ảnh");
  });

  it("AC-18: lỗi có role=alert và Tải lại, không kéo thẻ khác", () => {
    const html = renderToStaticMarkup(createElement(RenderCardError));

    expect(html).toContain('role="alert"');
    expect(html).toContain("Tải lại");
  });
});

describe("ChannelCardView", () => {
  it("AC-11: tên kênh, lượt xem 28 ngày, delta tuần, CTR/giữ chân có màu, sparkline có alt chữ", () => {
    const html = renderToStaticMarkup(createElement(ChannelCardView, { model: CARD }));

    expect(html).toContain("Chuyện Đời Lắng Đọng");
    expect(html).toContain("3.482");
    expect(html).toContain("▲ 12%");
    expect(html).toMatch(/data-tone="good"[^>]*>4,2%/);
    expect(html).toMatch(/data-tone="low"[^>]*>33%/);
    expect(html).toContain('role="img"');
    expect(html).toContain('stroke-dasharray');
  });

  it("AC-11: thanh giờ xem / đăng ký tới mốc, video kế tiếp, vừa đăng kèm lượt xem", () => {
    const html = renderToStaticMarkup(createElement(ChannelCardView, { model: CARD }));

    expect(html).toContain("1.000 / 4.000");
    expect(html).toContain("250 / 1.000");
    expect(html).toContain("Hôm nay 21:00");
    expect(html).toContain("Vừa đăng · Ch.36");
    expect(html).toContain("3.480");
  });

  it("AC-11: chưa có dữ liệu → khối gạch chéo và lời giải thích, không số 0 giả", () => {
    const html = renderToStaticMarkup(createElement(ChannelCardView, { model: { ...CARD, hasData: false, viewsText: "—", spark: null, weekDelta: null, last: null } }));

    expect(html).toContain("ui-hatch");
    expect(html).not.toContain("▲");
  });

  it("AC-11: kênh cần kết nối lại có link kết nối", () => {
    const html = renderToStaticMarkup(createElement(ChannelCardView, { model: { ...CARD, reconnectHref: "/studio/analytics" } }));

    expect(html).toContain("Kết nối lại");
    expect(html).toContain('href="/studio/analytics"');
  });

  it("AC-18: thẻ kênh lỗi có role=alert", () => {
    expect(renderToStaticMarkup(createElement(ChannelCardError, { name: "Sử Ký Kể Chuyện" }))).toContain('role="alert"');
  });
});
