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

/**
 * Test này chạy ESLint thật (nạp toàn bộ cấu hình + plugin) nên là test tích hợp: chạy riêng ~4 s, nhưng khi cả bộ
 * unit test chạy song song trên cùng máy thì CPU bị tranh và vượt 15 s. Giới hạn riêng cho test này, không áp cho test khác.
 */
const ESLINT_INTEGRATION_TEST_TIMEOUT_MS = 60_000;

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
}, ESLINT_INTEGRATION_TEST_TIMEOUT_MS);
