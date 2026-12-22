import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const pathnameMock = vi.hoisted(() => ({ current: "/" }));

vi.mock("next/navigation", () => ({ usePathname: () => pathnameMock.current }));

import { AmbientBackground } from "./ambient-root";

function renderAt(pathname: string): string {
  pathnameMock.current = pathname;
  return renderToStaticMarkup(createElement(AmbientBackground));
}

describe("AmbientBackground", () => {
  beforeEach(() => {
    pathnameMock.current = "/";
  });

  it.each(["/videos", "/videos/42", "/series", "/studio", "/studio/analytics", "/usage", "/settings"])(
    "AC-1: %s không canvas, không poster, không scrim",
    (pathname) => {
      const markup = renderAt(pathname);

      expect(markup).not.toContain("<canvas");
      expect(markup).not.toContain("background-image");
      expect(markup).not.toContain("content-scrim");
    },
  );

  it("AC-1: /login có poster tien-canh và scrim", () => {
    const markup = renderAt("/login");

    expect(markup).toContain("/realms/tien-canh.webp");
    expect(markup).toContain("content-scrim");
  });
});
