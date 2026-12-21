import { describe, expect, it } from "vitest";
import { MAIN_TABS, MORE_DESTINATIONS, MORE_GROUPS, MoreGroup, activeTabKey } from "./tab-bar";

describe("activeTabKey", () => {
  it.each([
    ["/", "today"],
    ["/stories", "stories"],
    ["/videos/12", "stories"],
    ["/series", "stories"],
    ["/series/3", "stories"],
    ["/chapters/9", "stories"],
    ["/lich-su", "stories"],
    ["/videos", "system"],
    ["/studio/edit/5", "system"],
    ["/studio/pipeline/5", "system"],
    ["/studio/analytics", "channel"],
    ["/trends", "channel"],
    ["/usage", "channel"],
    ["/studio", "system"],
    ["/studio/music", "system"],
    ["/settings/ai", "system"],
  ])("maps %s to %s", (path, key) => {
    expect(activeTabKey(path)).toBe(key);
  });

  it("AC-8 Xưởng phim của một video thuộc tab Truyện", () => {
    expect(activeTabKey("/videos/12/edit")).toBe("stories");
  });

  it("AC-8 tab Hệ thống dẫn tới Video cũ; Xưởng phim đã gộp vào Truyện nên không còn thẻ riêng", () => {
    const labels = Object.fromEntries(MORE_DESTINATIONS.map(item => [item.href, item.label]));
    expect(labels["/studio/edit"]).toBeUndefined();
    expect(labels["/videos"]).toBe("Video cũ");
  });

  it("AC-8 menu trái không lặp các trang của Hệ thống (đã có lưới thẻ ở /studio)", () => {
    const system = MAIN_TABS.find(tab => tab.key === "system");
    expect(system?.children).toEqual([]);
  });

  it("does not treat a path that merely starts with a tab prefix as that tab", () => {
    expect(activeTabKey("/videos-archive")).toBe("system");
    expect(activeTabKey("/series2")).toBe("system");
  });

  it("selects no tab before the route is known", () => {
    expect(activeTabKey("")).toBeNull();
  });
});

describe("tab data", () => {
  it("has the four tabs in the standard order", () => {
    expect(MAIN_TABS.map(tab => tab.label)).toEqual(["Hôm nay", "Truyện", "Kênh", "Hệ thống"]);
    expect(MAIN_TABS.find(tab => tab.key === "stories")?.href).toBe("/stories");
    expect(MAIN_TABS.find(tab => tab.key === "system")?.href).toBe("/studio");
  });

  it("keeps every secondary page reachable from the More grid", () => {
    const hrefs = MORE_DESTINATIONS.map(item => item.href);
    for (const href of ["/studio/workflow", "/studio/ai/team", "/studio/ai/trace", "/studio/script-review", "/studio/music", "/studio/assets", "/studio/gpu", "/studio/lessons", "/trends", "/usage", "/settings/ai", "/studio/monitor", "/studio/ai", "/videos"]) {
      expect(hrefs).toContain(href);
    }
  });
});

describe("Đội AI / Theo dõi AI (AC-7)", () => {
  it("không còn trang Đoàn phim AI ở /studio/crew trong lưới Hệ thống", () => {
    expect(MORE_DESTINATIONS.map(item => item.href)).not.toContain("/studio/crew");
  });

  it("tab Hệ thống có hai mục con Đội AI và Theo dõi AI", () => {
    const system = MAIN_TABS.find(tab => tab.key === "system");
    expect(system?.children).toEqual([{ href: "/studio/ai/team", label: "Đội AI" }, { href: "/studio/ai/trace", label: "Theo dõi AI" }]);
  });
});

describe("AC-7: nhóm trang ở tab Hệ thống", () => {
  const labelsOf = (group: MoreGroup) => MORE_DESTINATIONS.filter(item => item.group === group).map(item => item.label);

  it("nhóm 'Hay dùng' đúng 9 mục theo thứ tự", () => {
    expect(labelsOf(MoreGroup.Daily)).toEqual(["Video cũ", "Viết bằng web", "Kiểm kịch bản", "Kiểm video", "Đội AI", "Thư viện ảnh", "Nhạc", "Xu hướng", "Chi phí AI"]);
  });

  it("nhóm 'Cài đặt & hệ thống' đúng 8 mục theo thứ tự", () => {
    expect(labelsOf(MoreGroup.System)).toEqual(["Quy trình", "AI theo việc", "Theo dõi AI", "GPU", "Tình trạng hệ thống", "Kinh nghiệm AI", "Đối thủ", "Cài đặt"]);
  });

  it("mọi trang thuộc đúng một nhóm và nhãn nhóm đúng chữ", () => {
    expect(labelsOf(MoreGroup.Daily).length + labelsOf(MoreGroup.System).length).toBe(MORE_DESTINATIONS.length);
    expect(MORE_GROUPS.map(group => group.label)).toEqual(["Hay dùng", "Cài đặt & hệ thống"]);
  });
});
