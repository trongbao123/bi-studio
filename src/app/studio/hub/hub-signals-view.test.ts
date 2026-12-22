import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { LimitRow } from "@/lib/limits";
import { HubSignalsView } from "./hub-signals-view";

/** Hàng hạn mức giả đã dùng một phần trăm. */
function rowAt(id: string, name: string, percent: number | null): LimitRow {
  return { id, name, brand: "kaggle", source: "api", windows: [{ label: "Tuần này", used: percent, total: percent === null ? null : 30, percent, unit: "giờ", resetsAt: null }], note: null, asOf: null };
}

describe("AC-5 tín hiệu trên trang Hệ thống", () => {
  it("AC-5 kể nguồn sắp cạn, đếm số nguồn và trỏ về Hạn mức", () => {
    const markup = renderToStaticMarkup(createElement(HubSignalsView, { rows: [rowAt("kaggle", "Kaggle GPU", 90), rowAt("vidiq", "vidIQ", 20)] }));

    expect(markup).toContain("Cần để ý");
    expect(markup).toContain("Kaggle GPU");
    expect(markup).not.toContain("vidIQ");
    expect(markup).toContain('href="/usage"');
    expect(markup).toContain("nguồn sắp cạn");
  });

  it("AC-5 mọi nguồn ổn thì nói ổn", () => {
    const markup = renderToStaticMarkup(createElement(HubSignalsView, { rows: [rowAt("kaggle", "Kaggle GPU", 10)] }));

    expect(markup).toContain("Mọi thứ ổn");
  });

  it("AC-4 chưa đọc được hạn mức thì hiện dấu gạch, không bịa số", () => {
    const markup = renderToStaticMarkup(createElement(HubSignalsView, { rows: null }));

    expect(markup).toContain("Chưa đọc được hạn mức");
    expect(markup).toContain(">—<");
  });

  it("AC-11 dùng token chung có fallback", () => {
    const markup = renderToStaticMarkup(createElement(HubSignalsView, { rows: [] }));

    expect(markup).toContain("var(--panel,");
    expect(markup).not.toContain("glass");
  });
});
