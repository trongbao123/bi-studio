import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { LimitWindow } from "@/lib/limits";
import { LimitWindowBar } from "./limit-window-bar";

/** Cửa sổ hạn mức giả với phần trăm cho trước. */
function windowAt(percent: number | null): LimitWindow {
  return { label: "Tuần này", used: percent, total: 100, percent, unit: "giờ", resetsAt: null };
}

const NOW = new Date("2026-12-22T00:00:00Z");

describe("AC-9 thanh hạn mức", () => {
  it.each([[89, false], [90, true], [100, true]])("%s%% sắp cạn = %s", (percent, flagged) => {
    const markup = renderToStaticMarkup(createElement(LimitWindowBar, { window: windowAt(percent), now: NOW }));

    expect(markup.includes("Sắp cạn") || markup.includes("Đã hết")).toBe(flagged);
  });

  it("AC-9 100% ghi Đã hết, 90% ghi Sắp cạn", () => {
    expect(renderToStaticMarkup(createElement(LimitWindowBar, { window: windowAt(100), now: NOW }))).toContain("Đã hết");
    expect(renderToStaticMarkup(createElement(LimitWindowBar, { window: windowAt(90), now: NOW }))).toContain("Sắp cạn");
  });

  it("AC-4 không số thì không nhãn mức và không bịa mốc đặt lại", () => {
    const markup = renderToStaticMarkup(createElement(LimitWindowBar, { window: windowAt(null), now: NOW }));

    expect(markup).not.toContain("Sắp cạn");
    expect(markup).not.toContain("Làm mới");
  });

  it("AC-15 mốc làm mới đã qua thì ghi Đã làm mới, không ghi còn 0 phút", () => {
    const stale: LimitWindow = { ...windowAt(20), resetsAt: "2026-12-21T00:00:00.000Z" };
    const markup = renderToStaticMarkup(createElement(LimitWindowBar, { window: stale, now: NOW }));

    expect(markup).toContain("Đã làm mới");
    expect(markup).not.toContain("còn 0 phút");
  });
});
