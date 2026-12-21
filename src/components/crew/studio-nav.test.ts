import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { StudioNavigation } from "./studio-nav";

const route = vi.hoisted(() => ({ pathname: "/studio/crew", params: new URLSearchParams() }));

vi.mock("next/navigation", () => ({
  usePathname: () => route.pathname,
  useSearchParams: () => route.params,
}));

function currentLabel(markup: string): string {
  const link = markup.match(/<a [^>]*aria-current="page"[^>]*>(.*?)<\/a>/)?.[1] ?? "";
  return link.replace(/<[^>]+>/g, "");
}

describe("Studio sidebar navigation", () => {
  it("renders the four main groups with no collapsible group and no sub-items before the route is known", () => {
    const markup = renderToStaticMarkup(createElement(StudioNavigation, { pending: true }));
    expect(markup).not.toContain("<details");
    expect(markup.match(/<a /g)).toHaveLength(4);
    expect(markup).toContain('href="/stories"');
    expect(markup).not.toContain("aria-current");
  });

  it.each([
    ["/", "Hôm nay"],
    ["/studio/ai/team", "Đội AI"],
    ["/studio/ai/trace", "Theo dõi AI"],
    ["/studio/tasks", "Hệ thống"],
    ["/usage", "Chi phí AI"],
    ["/studio/assets", "Hệ thống"],
    ["/studio/lessons", "Hệ thống"],
    ["/lich-su", "Truyện"],
    ["/stories", "Truyện"],
    ["/chapters/42", "Truyện"],
    ["/trends", "Xu hướng"],
    ["/videos/12", "Truyện"],
    ["/videos", "Hệ thống"],
  ])("marks exactly one current destination for %s", (path, label) => {
    route.pathname = String(path);
    const markup = renderToStaticMarkup(createElement(StudioNavigation));
    expect(markup.match(/aria-current="page"/g)).toHaveLength(1);
    expect(currentLabel(markup)).toBe(label);
  });
});
