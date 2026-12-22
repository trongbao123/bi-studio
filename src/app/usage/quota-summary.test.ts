import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { LimitRow, LimitWindow } from "@/lib/limits";
import { QuotaSummary } from "./quota-summary";

/** Cửa sổ hạn mức giả. */
function windowOf(percent: number | null, patch: Partial<LimitWindow> = {}): LimitWindow {
  return { label: "Tuần này", used: percent, total: percent === null ? null : 100, percent, unit: "giờ", resetsAt: null, ...patch };
}

/** Hàng hạn mức giả. */
function rowOf(id: string, name: string, windows: LimitWindow[]): LimitRow {
  return { id, name, brand: "kaggle", source: "api", windows, note: null, asOf: null };
}

const ROWS = [
  rowOf("kaggle", "Kaggle GPU", [windowOf(90, { used: 27, total: 30, resetsAt: "2026-12-27T00:00:00.000Z" })]),
  rowOf("vidiq", "vidIQ", [windowOf(null)]),
  rowOf("chatgpt-image", "Vẽ ảnh", [windowOf(100, { used: 36, total: 36, unit: "ảnh" })]),
  rowOf("claude-plan", "Claude", [windowOf(46)]),
];

describe("AC-4 và AC-9 thẻ tóm tắt hạn mức", () => {
  const markup = renderToStaticMarkup(createElement(QuotaSummary, { rows: ROWS, now: new Date("2026-12-22T00:00:00Z") }));

  it("AC-4 bốn thẻ đúng tên và nhãn mức", () => {
    for (const text of ["GPU Kaggle", "vidIQ", "Vẽ ảnh · ChatGPT", "Claude · gói Pro", "Sắp cạn", "Hết", "Chưa có số", "Ổn"]) {
      expect(markup).toContain(text);
    }
  });

  it("AC-4 thiếu số hiện dấu gạch, có số hiện đã dùng trên tổng", () => {
    expect(markup).toContain("27 / 30 giờ");
    expect(markup).toContain(">—<");
  });

  it("AC-11 chỉ dùng biến token có fallback, không lớp glass cũ, không select gốc", () => {
    expect(markup).toContain("var(--panel,");
    expect(markup).not.toContain("glass");
    expect(markup).not.toContain("<select");
  });

  it("AC-5 mục Cần để ý kể nguồn từ 90% trở lên", () => {
    expect(markup).toContain("Cần để ý");
    expect(markup).toContain("Kaggle GPU");
  });

  it("AC-5 mọi nguồn ổn thì nói ổn", () => {
    const calm = renderToStaticMarkup(createElement(QuotaSummary, { rows: [rowOf("kaggle", "Kaggle GPU", [windowOf(10)])], now: new Date("2026-12-22T00:00:00Z") }));

    expect(calm).toContain("Mọi nguồn còn đủ");
  });

  it("AC-4 thẻ có mốc thật hiện Đặt lại kèm ngày, thẻ không có mốc thì không bịa", () => {
    expect(markup.match(/Đặt lại/g)).toHaveLength(1);
    expect(markup).toContain("27/12");
  });

  it("AC-4 thẻ thiếu số chỉ một dấu gạch mỗi thẻ, không lặp dấu gạch nhỏ", () => {
    const empty = renderToStaticMarkup(createElement(QuotaSummary, { rows: [], now: new Date("2026-12-22T00:00:00Z") }));

    expect(empty.match(/>—</g)).toHaveLength(4);
  });

  it("AC-15 mốc đã qua thì nói Đã đặt lại, không ghi còn 0 phút", () => {
    const stale = [rowOf("kaggle", "Kaggle GPU", [windowOf(10, { resetsAt: "2026-12-21T00:00:00.000Z" })])];
    const past = renderToStaticMarkup(createElement(QuotaSummary, { rows: stale, now: new Date("2026-12-22T00:00:00Z") }));

    expect(past).toContain("Đã đặt lại");
    expect(past).not.toContain("còn 0 phút");
  });
});
