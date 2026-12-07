import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { AppShell } from "./app-shell";

const route = vi.hoisted(() => ({ segment: "series", suspended: false }));
vi.mock("next/navigation", () => ({
  useSelectedLayoutSegment: () => {
    if (route.suspended) throw new Promise<void>(() => {});
    return route.segment;
  },
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => `/${route.segment}`,
}));
vi.mock("@/app/login/actions", () => ({ logoutAction: vi.fn() }));

it.each([
  ["series", "app"], ["videos", "app"], ["studio", "studio"], ["login", "public"],
])("selects the shell for active segment %s with Studio retained in the DOM", (segment, mode) => {
  route.segment = segment;
  const retained = React.createElement("div", { hidden: true, className: "studio-shell-workspace" });
  const html = renderToStaticMarkup(React.createElement(AppShell, null, retained));
  expect(html).toContain(`data-shell-mode="${mode}"`);
});

it("provides a loading shell while the dynamic segment is unresolved", () => {
  route.suspended = true;
  try {
    const html = renderToStaticMarkup(React.createElement(AppShell, null, "Studio"));
    expect(html).toContain("Đang mở không gian làm việc");
  } finally {
    route.suspended = false;
  }
});


it.each(["series", "studio", "videos"])("shows one shared destination menu on %s", segment => {
  route.segment = segment;
  const html = renderToStaticMarkup(React.createElement(AppShell, null, "Nội dung"));
  expect(html.match(/<nav aria-label="Điều hướng chính"/g)).toHaveLength(1);
  expect(html).not.toContain("data-global-tabs");
  expect(html).toContain('href="/studio/inbox"');
  expect(html).not.toContain('href="/studio/approvals"');
});

it.each(["login", "about", "privacy"])("omits search and workspace controls on /%s", segment => {
  route.segment = segment;
  const html = renderToStaticMarkup(React.createElement(AppShell, null, "Trang công khai"));
  expect(html).not.toContain("Tìm nhanh và lệnh");
  expect(html).not.toContain("studio-shell-workspace");
});
