import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { StudioPauseControl } from "@/components/crew/studio-pause-control";

vi.mock("@/app/studio/pause-actions", () => ({ setStudioAiPauseAction: vi.fn() }));

it("keeps the global scope in the control name and explains pause on demand", () => {
  const html = renderToStaticMarkup(React.createElement(StudioPauseControl, { paused: false }));
  expect(html).toContain("Tạm dừng AI");
  expect(html).toContain("Tất cả kênh");
  expect(html).toContain("<details");
});

it("keeps resume reachable from the same toolbar", () => {
  const html = renderToStaticMarkup(React.createElement(StudioPauseControl, { paused: true }));
  expect(html).toContain("Tiếp tục AI");
});
