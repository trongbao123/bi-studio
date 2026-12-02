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
  it("groups operation links in native collapsible sections", () => {
    const markup = renderToStaticMarkup(createElement(StudioNavigation, { pending: true }));
    expect(markup).toContain("<details open");
    expect(markup).toMatch(/<summary[^>]*>.*Điều hành<\/span>.*?<\/summary>/);
    expect(markup).toMatch(/<summary[^>]*>.*Sản xuất<\/span>.*?<\/summary>/);
    expect(markup).toContain('href="/studio/inbox"');
    expect(markup).toContain('href="/studio/edit"');
    expect(markup).toMatch(/<a aria-label="Dự án phim"[^>]+href="\/series">/);
  });

  it("uses the crew view query and asset kind to mark only the matching link current", () => {
    route.pathname = "/studio/crew";
    route.params = new URLSearchParams("view=org&role=writer");
    const crew = renderToStaticMarkup(createElement(StudioNavigation));
    expect(crew).toContain('aria-label="Sơ đồ tổ chức" title="Sơ đồ tổ chức" aria-current="page"');
    expect(crew).not.toContain('aria-label="Operations Matrix" title="Operations Matrix" aria-current="page"');

    route.pathname = "/studio/assets";
    route.params = new URLSearchParams("kind=audio");
    const assets = renderToStaticMarkup(createElement(StudioNavigation));
    expect(assets).toContain('aria-label="Âm thanh" title="Âm thanh" aria-current="page"');
    expect(assets).not.toContain('aria-label="Hình ảnh &amp; Video" title="Hình ảnh &amp; Video" aria-current="page"');
  });
});
