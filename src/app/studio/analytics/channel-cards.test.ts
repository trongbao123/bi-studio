import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ChannelDailyView } from "@/lib/youtube-analytics";
import { buildChannelCard, type ChannelCardInput } from "./channel-page-view";
import { ChannelCardsView } from "./channel-cards";
import { ChannelPageError, ChannelPageSkeleton } from "./channel-page-states";

/**
 * Chuỗi 28 ngày lượt xem, đỉnh 43 ở ngày thứ 11.
 * @returns 28 điểm ngày tăng dần từ 2026-12-01
 */
function twentyEightDays(): ChannelDailyView[] {
  return Array.from({ length: 28 }, (_, index) => ({ day: `2026-12-${String(index + 1).padStart(2, "0")}`, views: index === 10 ? 43 : 1 }));
}

/**
 * Đầu vào thẻ mẫu.
 * @param patch - trường cần đổi
 * @returns đầu vào thẻ
 */
function cardInput(patch: Partial<ChannelCardInput>): ChannelCardInput {
  return {
    key: "chuyen-doi", name: "Chuyện Đời Lắng Đọng", isDisconnected: false, hours: 550, goalHours: 4000, subs: 19, goalSubs: 1000,
    snapshotError: null, videoCount: 5, daily: twentyEightDays(), ...patch,
  };
}

/**
 * Markup của khối thẻ kênh.
 * @param inputs - đầu vào từng thẻ
 * @returns HTML tĩnh
 */
function cardsMarkup(...inputs: ChannelCardInput[]): string {
  const cards = inputs.map((input) => buildChannelCard(input));

  return renderToStaticMarkup(createElement(ChannelCardsView, { cards }));
}

const SECOND = { key: "lich-su", name: "Sử Ký Kể Chuyện" };

describe("ChannelCardsView", () => {
  it("AC-1: mỗi kênh một thẻ với hai thanh tiến độ có số trên mốc và một câu nhận xét", () => {
    const markup = cardsMarkup(cardInput({}), cardInput({ ...SECOND, hours: 0, subs: 1 }));

    expect(markup.match(/<article/g)).toHaveLength(2);
    expect(markup).toContain("Chuyện Đời Lắng Đọng");
    expect(markup).toContain("Sử Ký Kể Chuyện");
    expect(markup.match(/role="progressbar"/g)).toHaveLength(4);
    expect(markup).toContain("550 / 4.000");
    expect(markup).toContain("19 / 1.000");
    expect(markup).toContain("Còn thiếu");
  });

  it("AC-2: có số theo ngày → biểu đồ SVG với trục dọc 3 mốc, nhãn ngày d/m, tổng và dòng chú thích", () => {
    const markup = cardsMarkup(cardInput({}));

    expect(markup).toContain("<svg");
    expect(markup).toContain('role="img"');
    expect(markup).toMatch(/aria-label="[^"]*tổng 70/);
    expect(markup).toContain("Tổng 28 ngày: 70 lượt xem");
    for (const label of ["1/12", "8/12", "15/12", "21/12", "28/12", ">50<", ">25<", ">0<"]) {
      expect(markup).toContain(label);
    }
    expect(markup).toContain("Mỗi điểm là lượt xem của cả kênh trong một ngày (gồm cả video ngắn).");
  });

  it("AC-2: thiếu số theo ngày → hộp giải thích, không SVG", () => {
    const markup = cardsMarkup(cardInput({ daily: null }));

    expect(markup).not.toContain("<svg");
    expect(markup).toContain("Chưa có số lượt xem theo ngày của kênh này.");
    expect(markup).toContain("Số liệu theo ngày được lưu mỗi sáng");
  });

  it("AC-4: mất kết nối → hộp giải thích kèm đúng 1 nút Kết nối lại YouTube, không thanh tiến độ", () => {
    const markup = cardsMarkup(cardInput({ isDisconnected: true }));

    expect(markup.match(/href="\/api\/youtube\/connect\?channel=chuyen-doi"/g)).toHaveLength(1);
    expect(markup).toContain("Kết nối lại YouTube");
    expect(markup.match(/Cần cấp lại quyền xem số liệu YouTube\./g)).toHaveLength(1);
    expect(markup).not.toContain('role="progressbar"');
    expect(markup).not.toContain("<svg");
  });

  it("AC-5: chữ không kỹ thuật, không cỡ chữ dưới 14px, dùng bề mặt panel và nút btn-solid", () => {
    const markup = cardsMarkup(cardInput({}), cardInput({ ...SECOND, isDisconnected: true }));

    expect(markup).not.toMatch(/snapshot|vidiq|retention/i);
    expect(markup).not.toMatch(/text-xs|text-\[(?:[0-9]|1[0-3])px\]/);
    expect(markup).toContain("bg-panel");
    expect(markup).toContain("btn-solid");
  });

  it("AC-8: một thẻ mất kết nối không làm trống thẻ kia", () => {
    const markup = cardsMarkup(cardInput({ isDisconnected: true }), cardInput({ ...SECOND }));

    expect(markup.match(/<svg/g)).toHaveLength(1);
    expect(markup).toContain('href="/api/youtube/connect?channel=chuyen-doi"');
    expect(markup).toContain("Sử Ký Kể Chuyện");
  });

  it("AC-9: kênh 0 video → câu hướng dẫn, hai thanh vẫn hiện số thật, không biểu đồ", () => {
    const markup = cardsMarkup(cardInput({ videoCount: 0, hours: 0, subs: 1 }));

    expect(markup).toContain("Chưa có video nào được đăng. Duyệt các video đang chờ để kênh bắt đầu có người xem.");
    expect(markup).toContain("0 / 4.000");
    expect(markup).toContain("1 / 1.000");
    expect(markup).not.toContain("<svg");
  });

  it("AC-11: thiếu giờ xem và đăng ký nhưng nối được → thanh hiện gạch ngang và câu chưa có số liệu, không số 0 giả", () => {
    const markup = cardsMarkup(cardInput({ hours: null, subs: null, daily: null }));

    expect(markup.match(/—/g)?.length).toBeGreaterThanOrEqual(2);
    expect(markup).toContain("Chưa có số liệu giờ xem và người đăng ký.");
    expect(markup).not.toContain("0 / 4.000");
  });
});

describe("trạng thái cả trang", () => {
  it("AC-6: khung xương có chữ Đang tải số liệu… và role status", () => {
    const markup = renderToStaticMarkup(createElement(ChannelPageSkeleton));

    expect(markup).toContain("Đang tải số liệu…");
    expect(markup).toContain('role="status"');
  });

  it("AC-7: lỗi tải → Chưa mở được trang Kênh và nút Tải lại về chính trang", () => {
    const markup = renderToStaticMarkup(createElement(ChannelPageError));

    expect(markup).toContain("Chưa mở được trang Kênh");
    expect(markup).toContain("Tải lại");
    expect(markup).toContain('href="/studio/analytics"');
  });
});
