import { describe, expect, it } from "vitest";
import { routeScene } from "./route-scene";

describe("routeScene", () => {
  it.each(["/login", "/about", "/privacy", "/about/"])("%s -> hero", (p) => {
    expect(routeScene(p)).toBe("hero");
  });
  it("/ -> hero-lite", () => {
    expect(routeScene("/")).toBe("hero-lite");
  });
  it.each(["/videos/12", "/videos/abc/", "/videos/10001"])("%s -> off", (p) => {
    expect(routeScene(p)).toBe("off");
  });
  it.each(["/studio", "/studio/edit/3", "/series", "/videos", "/series/3", "/videos/12/edit", "/trends", "/usage", "/lich-su", "/settings/ai"])(
    "%s -> workshop backdrop",
    (p) => {
      expect(routeScene(p)).toBe("hero-lite");
    },
  );
});
