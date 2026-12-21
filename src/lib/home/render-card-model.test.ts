import { describe, expect, it } from "vitest";
import { describeRenderCard, type RenderCardInput } from "./render-card-model";

const IDLE: RenderCardInput = { rendering: null, queued: 0, chapter: null, webArt: null };

describe("describeRenderCard", () => {
  it("AC-10: không dựng và không hàng chờ → Máy rảnh", () => {
    expect(describeRenderCard(IDLE)).toMatchObject({ isIdle: true, queued: 0, queueHref: "/studio/monitor" });
  });

  it("AC-10: đang dựng → phần trăm, bước, chương, link hàng chờ; hàng chờ lấy từ live", () => {
    const card = describeRenderCard({
      rendering: { id: 12, number: 39, pct: 58, live: "Dựng clip", updatedAt: "2026-12-21T12:00:00Z" }, queued: 2,
      chapter: { chapterNo: 39, title: "Gian bếp", channel: "chuyen-doi" }, webArt: null,
    });

    expect(card).toMatchObject({ isIdle: false, pct: 58, stepText: "Dựng clip", queued: 2, chapterNo: 39, title: "Gian bếp", videoHref: "/videos/12" });
  });

  it("AC-10: phần trăm chưa biết thì giữ null, không bịa 0", () => {
    const card = describeRenderCard({ ...IDLE, rendering: { id: 1, number: 2, pct: null, live: null, updatedAt: "" } });

    expect(card.pct).toBeNull();
    expect(card.stepText).toBeNull();
  });

  it("AC-10: chờ vẽ ảnh web hiện x/y và phần trăm; máy chỉ có hàng chờ chưa tính là rảnh", () => {
    const card = describeRenderCard({ ...IDLE, queued: 1, webArt: { done: 12, total: 36, chapterNo: 8, title: "Quảng Trị", channel: "lich-su" } });

    expect(card.isIdle).toBe(false);
    expect(card.web).toEqual({ done: 12, total: 36, percent: 33, chapterNo: 8, title: "Quảng Trị", channel: "lich-su" });
  });
});
