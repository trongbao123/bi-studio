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
  it("shows the crew flow once and keeps secondary groups closed before routing", () => {
    const markup = renderToStaticMarkup(createElement(StudioNavigation, { pending: true }));
    expect(markup).not.toMatch(/<details[^>]* open/);
    expect(markup.match(/href="\/studio\/crew"/g)).toHaveLength(1);
    expect(markup).not.toContain("?view=org");
    expect(markup).toContain('href="/studio/inbox"');
    expect(markup).toContain('href="/studio/edit"');
    expect(markup).toContain('href="/series"');
  });

  it.each([
    ["/studio/crew", "Luồng đoàn phim", 0],
    ["/studio/assets", "Kho tài nguyên", 1],
    ["/lich-su", "Truyện", 1],
    ["/chapters/42", "Truyện", 1],
    ["/usage", "Chi phí &amp; hạn mức", 1],
  ])("opens the containing section for %s", (path, label, openGroups) => {
    route.pathname = String(path);
    const markup = renderToStaticMarkup(createElement(StudioNavigation));
    expect(markup.match(/<details[^>]* open/g) ?? []).toHaveLength(Number(openGroups));
    expect(markup.match(/aria-current="page"/g)).toHaveLength(1);
    expect(markup).toContain(`title="${label}" aria-current="page"`);
  });
});
