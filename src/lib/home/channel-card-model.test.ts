import { describe, expect, it } from "vitest";
import { DeltaDirection } from "./enums/DeltaDirection.enum";
import { KpiTone } from "./enums/KpiTone.enum";
import { NOW } from "./__tests__/fixtures";
import { buildChannelCard, type ChannelCardSource } from "./channel-card-model";

const daily = (count: number, views = 100) => Array.from({ length: count }, (_, index) => ({ day: `2026-11-${String(index + 1).padStart(2, "0")}`, views: views + index }));

const FULL: ChannelCardSource = {
  key: "chuyen-doi", name: "Chuyện Đời Lắng Đọng", isReconnect: false,
  monetization: { progress: { hours: 1000, goalHours: 4000 } as never, reconnect: false, error: null, subscribers: 250, daily: daily(28) },
  health: { channel: "chuyen-doi", views: 4000, videoCount: 5, ctr: 4.2, min2: 33 },
  nextPublishAt: new Date("2026-12-21T14:00:00Z"),
  lastPublished: { chapterNo: 36, title: "Sổ đỏ", views: 3480, thumbText: "SỔ ĐỎ", coverUrl: null },
  goalSubs: 1000,
};

describe("buildChannelCard", () => {
  it("AC-11: lượt xem 28 ngày là tổng daily, CTR/giữ chân tô màu theo ngưỡng", () => {
    const card = buildChannelCard(FULL, NOW);

    expect(card.viewsText).toBe("3.178");
    expect(card).toMatchObject({ ctrText: "4,2%", ctrTone: KpiTone.Good, min2Text: "33%", min2Tone: KpiTone.Low, hasData: true });
  });

  it("AC-11: delta tuần từ weekOverWeekPercent, thanh tới mốc kiếm tiền, video kế tiếp, vừa đăng", () => {
    const card = buildChannelCard(FULL, NOW);

    expect(card.weekDelta?.direction).toBe(DeltaDirection.Up);
    expect(card).toMatchObject({ hoursPercent: 25, subsPercent: 25, hoursText: "1.000 / 4.000", subsText: "250 / 1.000", nextText: "Hôm nay 21:00" });
    expect(card.last).toMatchObject({ chapterNo: 36, viewsText: "3.480" });
    expect(card.spark).not.toBeNull();
  });

  it("AC-6 [YC-1]: video vừa đăng mang địa chỉ ảnh thật sang thẻ kênh", () => {
    const lastPublished = { chapterNo: 39, title: "Con dâu bán", views: 29, thumbText: "CON DÂU BÁN", coverUrl: "https://i.ytimg.com/vi/yt1/mqdefault.jpg" };
    const card = buildChannelCard({ ...FULL, lastPublished }, NOW);

    expect(card.last?.coverUrl).toBe("https://i.ytimg.com/vi/yt1/mqdefault.jpg");
  });

  it("AC-11: chưa có dữ liệu daily → gạch chéo (hasData false), không có sparkline hay delta, số thiếu là —", () => {
    const card = buildChannelCard({ ...FULL, monetization: undefined, health: { ...FULL.health, views: null, ctr: null, min2: null }, lastPublished: null }, NOW);

    expect(card).toMatchObject({ hasData: false, viewsText: "—", ctrText: "—", min2Text: "—", subsText: "—", spark: null, weekDelta: null, last: null });
  });

  it("AC-11: kênh cần kết nối lại → cờ reconnect kèm link, vẫn dựng được phần còn lại", () => {
    const card = buildChannelCard({ ...FULL, isReconnect: true }, NOW);

    expect(card.reconnectHref).toBe("/studio/analytics");
    expect(card.name).toBe("Chuyện Đời Lắng Đọng");
  });

  it("AC-11: chưa hẹn video kế tiếp thì ghi 'Chưa hẹn giờ'", () => {
    expect(buildChannelCard({ ...FULL, nextPublishAt: null }, NOW).nextText).toBe("Chưa hẹn giờ");
  });
});
