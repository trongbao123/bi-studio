import { describe, expect, it } from "vitest";
import { MAIN_TABS, MORE_DESTINATIONS, activeTabKey } from "./tab-bar";

describe("activeTabKey", () => {
  it.each([
    ["/", "today"],
    ["/videos", "videos"],
    ["/videos/12", "videos"],
    ["/studio/edit/5", "videos"],
    ["/studio/pipeline/5", "videos"],
    ["/series", "series"],
    ["/series/3", "series"],
    ["/chapters/9", "series"],
    ["/lich-su", "series"],
    ["/studio/analytics", "channel"],
    ["/trends", "channel"],
    ["/usage", "channel"],
    ["/studio", "more"],
    ["/studio/music", "more"],
    ["/settings/ai", "more"],
  ])("maps %s to %s", (path, key) => {
    expect(activeTabKey(path)).toBe(key);
  });

  it("does not treat a path that merely starts with a tab prefix as that tab", () => {
    expect(activeTabKey("/videos-archive")).toBe("more");
    expect(activeTabKey("/series2")).toBe("more");
  });

  it("selects no tab before the route is known", () => {
    expect(activeTabKey("")).toBeNull();
  });
});

describe("tab data", () => {
  it("has the five tabs in the standard order", () => {
    expect(MAIN_TABS.map(tab => tab.label)).toEqual(["Hôm nay", "Video", "Truyện", "Kênh", "Thêm"]);
  });

  it("keeps every secondary page reachable from the More grid", () => {
    const hrefs = MORE_DESTINATIONS.map(item => item.href);
    for (const href of ["/studio/workflow", "/studio/crew", "/studio/script-review", "/studio/music", "/studio/assets", "/studio/gpu", "/studio/lessons", "/trends", "/usage", "/settings/ai", "/studio/monitor", "/studio/ai"]) {
      expect(hrefs).toContain(href);
    }
  });
});
