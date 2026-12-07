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
  it("keeps the menu at 5 primary + 5 advanced links and keeps secondary groups closed before routing", () => {
    const markup = renderToStaticMarkup(createElement(StudioNavigation, { pending: true }));
    expect(markup).not.toMatch(/<details[^>]* open/);
    expect(markup.match(/<a /g)).toHaveLength(10);
    expect(markup).not.toContain("?view=org");
    expect(markup).toContain('href="/studio/inbox"');
    expect(markup).toContain('href="/studio/edit"');
    expect(markup).toContain('href="/series"');
  });

  it.each([
    // Menu đã gộp (Tổng quan/Video/Truyện/Phân tích/Cài đặt phẳng; mọi trang chuyên sâu của đoàn phim vào MỘT mục "Nâng cao").
    ["/studio/crew", "Sản xuất", 1],
    ["/studio/tasks", "Sản xuất", 1],
    ["/studio/assets", "Xưởng dựng", 1],
    ["/studio/approvals", "Cần xử lý", 1],
    ["/lich-su", "Truyện", 0],
    ["/chapters/42", "Truyện", 0],
    ["/trends", "Phân tích", 0],
    ["/usage", "Chi phí &amp; GPU", 1],
  ])("opens the containing section for %s", (path, label, openGroups) => {
    route.pathname = String(path);
    const markup = renderToStaticMarkup(createElement(StudioNavigation));
    expect(markup.match(/<details[^>]* open/g) ?? []).toHaveLength(Number(openGroups));
    expect(markup.match(/aria-current="page"/g)).toHaveLength(1);
    expect(markup).toContain(`title="${label}" aria-current="page"`);
  });
});
