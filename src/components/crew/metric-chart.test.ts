import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { MetricChart } from "./metric-chart";

it.each(["lượt", "phút"])("keeps the source day and measured zero accessible for %s", unit => {
  const markup = renderToStaticMarkup(createElement(MetricChart, { unit, series: [
    { day: "2026-12-01", value: 0 }, { day: "2026-12-02", value: null },
  ] }));
  expect(markup).toContain(`aria-label="Biểu đồ ${unit} theo ngày"`);
  expect(markup).toContain(">0</span>");
  expect(markup).toContain('aria-label="Chưa ghi nhận"');
});

it("loads the chart runtime included in the studio build", async () => {
  const { Chart } = await import("chart.js");
  expect(typeof Chart.register).toBe("function");
});
