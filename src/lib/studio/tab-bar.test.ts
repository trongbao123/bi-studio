import { describe, expect, it } from "vitest";
import { MAIN_TABS, MORE_DESTINATIONS, MORE_GROUPS, MoreGroup, activeTabKey } from "./tab-bar";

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

  it("AC-8 Xưởng phim của một video thuộc tab Video", () => {
    expect(activeTabKey("/videos/12/edit")).toBe("videos");
  });

  it("AC-8 tab Video dẫn tới Xưởng phim bằng đúng nhãn", () => {
    const videos = MAIN_TABS.find(tab => tab.key === "videos");
    expect(videos?.children.find(child => child.href === "/studio/edit")?.label).toBe("Xưởng phim");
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

describe("AC-7: nhóm trang ở tab Thêm", () => {
  const labelsOf = (group: MoreGroup) => MORE_DESTINATIONS.filter(item => item.group === group).map(item => item.label);

  it("nhóm 'Hay dùng' đúng 8 mục theo thứ tự", () => {
    expect(labelsOf(MoreGroup.Daily)).toEqual(["Viết bằng web", "Kiểm kịch bản", "Kiểm video", "Đoàn phim AI", "Thư viện ảnh", "Nhạc", "Xu hướng", "Chi phí AI"]);
  });

  it("nhóm 'Cài đặt & hệ thống' đúng 7 mục theo thứ tự", () => {
    expect(labelsOf(MoreGroup.System)).toEqual(["Quy trình", "AI theo việc", "GPU", "Tình trạng hệ thống", "Kinh nghiệm AI", "Đối thủ", "Cài đặt"]);
  });

  it("mọi trang thuộc đúng một nhóm và nhãn nhóm đúng chữ", () => {
    expect(labelsOf(MoreGroup.Daily).length + labelsOf(MoreGroup.System).length).toBe(MORE_DESTINATIONS.length);
    expect(MORE_GROUPS.map(group => group.label)).toEqual(["Hay dùng", "Cài đặt & hệ thống"]);
  });
});
