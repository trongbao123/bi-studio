import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { StudioNavigation } from "./studio-nav";

const route = vi.hoisted(() => ({ pathname: "/studio/crew", params: new URLSearchParams() }));

vi.mock("next/navigation", () => ({
  usePathname: () => route.pathname,
  useSearchParams: () => route.params,
}));

describe("Studio sidebar navigation", () => {
  it("renders 7 flat links and no collapsible group", () => {
    const markup = renderToStaticMarkup(createElement(StudioNavigation, { pending: true }));
    expect(markup).not.toContain("<details");
    expect(markup.match(/<a /g)).toHaveLength(7);
    expect(markup).toContain('href="/videos"');
  });

  it.each([
    ["/studio/crew", "Hệ thống"],
    ["/studio/tasks", "Hệ thống"],
    ["/usage", "Hệ thống"],
    ["/studio/assets", "Thư viện"],
    ["/studio/lessons", "Cài đặt"],
    ["/lich-su", "Truyện"],
    ["/chapters/42", "Truyện"],
    ["/trends", "Phân tích"],
    ["/videos/12", "Video"],
  ])("highlights the containing section for %s", (path, label) => {
    route.pathname = String(path);
    const markup = renderToStaticMarkup(createElement(StudioNavigation));
    expect(markup.match(/aria-current="page"/g)).toHaveLength(1);
    expect(markup).toContain(`title="${label}" aria-current="page"`);
  });
});
