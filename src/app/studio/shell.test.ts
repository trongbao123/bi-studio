import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { StudioPauseControl } from "@/components/crew/studio-pause-control";

vi.mock("@/app/studio/pause-actions", () => ({ setStudioAiPauseAction: vi.fn() }));

it("keeps the global scope in the accessible description and explains pause on demand", () => {
  const html = renderToStaticMarkup(React.createElement(StudioPauseControl, { paused: false }));
  expect(html).toContain("Tạm dừng AI");
  const scopeId = html.match(/<button[^>]+aria-describedby="([^"]+)"/)?.[1];
  expect(scopeId).toBeTruthy();
  expect(html).toContain(`<p id="${scopeId}"`);
  expect(html).toMatch(/Tất cả kênh[^<]+không được hoàn phí/);
  expect(html).toContain("<details");
});

it("keeps resume reachable from the same toolbar", () => {
  const html = renderToStaticMarkup(React.createElement(StudioPauseControl, { paused: true }));
  expect(html).toContain("Tiếp tục AI");
});

it("restores browser panel preferences without synchronous render cascades", async () => {
  const { ESLint } = await import("eslint");
  const reports = await new ESLint().lintFiles([
    "src/components/crew/studio-sidebar.tsx",
    "src/components/crew/workforce-console.tsx",
  ]);
  const cascades = reports.flatMap(report =>
    report.messages.filter(message => message.ruleId === "react-hooks/set-state-in-effect"),
  );
  expect(cascades).toEqual([]);
}, 15000);
