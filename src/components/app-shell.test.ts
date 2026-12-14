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


it.each(["series", "studio", "videos"])("shows the five main destinations once in the side menu and once in the bottom tab bar on %s", segment => {
  route.segment = segment;
  const html = renderToStaticMarkup(React.createElement(AppShell, null, "Nội dung"));
  expect(html.match(/<nav aria-label="Điều hướng chính"/g)).toHaveLength(1);
  expect(html.match(/<nav aria-label="Thanh tab"/g)).toHaveLength(1);
  expect(html).not.toContain("data-global-tabs");
  for (const label of ["Hôm nay", "Video", "Truyện", "Kênh", "Thêm"]) expect(html).toContain(`>${label}</span>`);
  expect(html).not.toContain("workspace-menu-trigger");
  expect(html).not.toContain('href="/studio/inbox"');
});

it.each(["login", "about", "privacy"])("omits search and workspace controls on /%s", segment => {
  route.segment = segment;
  const html = renderToStaticMarkup(React.createElement(AppShell, null, "Trang công khai"));
  expect(html).not.toContain("Tìm nhanh và lệnh");
  expect(html).not.toContain("studio-shell-workspace");
});

it.each(["series", "studio"])("G5: bộ chọn kênh trên thanh trên hiện cả trên điện thoại (%s)", segment => {
  route.segment = segment;
  const html = renderToStaticMarkup(React.createElement(AppShell, { channelSwitch: "CHANNEL-MARKER" } as React.ComponentProps<typeof AppShell>, "Nội dung"));
  const wrapper = html.match(/<div class="([^"]*)">CHANNEL-MARKER<\/div>/);
  expect(wrapper).not.toBeNull();
  expect(wrapper?.[1]).not.toContain("hidden");
});

it.each(["series", "studio", "videos"])("AC-7: 'Đăng xuất' đúng một lần và 'Truyện mới' tối đa một lần (mục con) trên %s", segment => {
  route.segment = segment;
  const html = renderToStaticMarkup(React.createElement(AppShell, null, "Nội dung"));
  expect(html.match(/>Đăng xuất</g)).toHaveLength(1);
  expect((html.match(/>Truyện mới</g) ?? []).length).toBeLessThanOrEqual(1);
});

it("AC-7: 'Truyện mới' là mục con dưới Truyện", () => {
  route.segment = "series";
  const html = renderToStaticMarkup(React.createElement(AppShell, null, "Nội dung"));
  expect(html.match(/>Truyện mới</g)).toHaveLength(1);
  expect(html).toContain('href="/series/new"');
});
