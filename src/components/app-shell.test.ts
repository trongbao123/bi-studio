import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { AppShell } from "./app-shell";

const route = vi.hoisted(() => ({ segment: "series" }));
vi.mock("next/navigation", () => ({
  useSelectedLayoutSegment: () => route.segment,
  usePathname: () => `/${route.segment}`,
}));
vi.mock("@/app/login/actions", () => ({ logoutAction: vi.fn() }));

it.each([
  ["series", "app"], ["videos", "app"], ["studio", "studio"], ["login", "public"],
])("selects the shell for active segment %s with Studio retained in the DOM", (segment, mode) => {
  route.segment = segment;
  const retained = React.createElement("div", { hidden: true, className: "studio-shell-workspace" });
  const html = renderToStaticMarkup(React.createElement(AppShell, { children: retained }));
  expect(html).toContain(`data-shell-mode="${mode}"`);
});
