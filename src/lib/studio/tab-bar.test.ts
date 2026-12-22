import { describe, expect, it } from "vitest";
import { MAIN_TABS, MORE_DESTINATIONS, MORE_GROUPS, activeTabKey } from "./tab-bar";

describe("activeTabKey", () => {
  it.each([
    ["/", "today"],
    ["/stories", "stories"],
    ["/videos/12", "stories"],
    ["/series", "stories"],
    ["/series/3", "stories"],
    ["/chapters/9", "stories"],
    ["/lich-su", "stories"],
    ["/videos", "video"],
    ["/studio/edit/5", "system"],
    ["/studio/pipeline/5", "system"],
    ["/studio/analytics", "channel"],
    ["/trends", "channel"],
    ["/usage", "system"],
    ["/studio", "system"],
    ["/studio/music", "system"],
    ["/settings/ai", "system"],
  ])("maps %s to %s", (path, key) => {
    expect(activeTabKey(path)).toBe(key);
  });

  it("AC-8 Xưởng phim của một video thuộc tab Truyện", () => {
    expect(activeTabKey("/videos/12/edit")).toBe("stories");
  });

  it("AC-8 mục Video đã có ở menu trái; Xưởng phim đã gộp vào Truyện nên không còn thẻ riêng", () => {
    const labels = Object.fromEntries(MORE_DESTINATIONS.map(item => [item.href, item.label]));
    expect(labels["/studio/edit"]).toBeUndefined();
    expect(labels["/videos"]).toBeUndefined();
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
    expect(MAIN_TABS.map(tab => tab.label)).toEqual(["Hôm nay", "Truyện", "Video", "Kênh", "Hệ thống"]);
    expect(MAIN_TABS.find(tab => tab.key === "stories")?.href).toBe("/stories");
    expect(MAIN_TABS.find(tab => tab.key === "system")?.href).toBe("/studio");
  });

  it("AC-2 mục Video trỏ /videos", () => {
    expect(MAIN_TABS.find(tab => tab.key === "video")?.href).toBe("/videos");
  });

  it("keeps every secondary page reachable from the More grid", () => {
    const hrefs = MORE_DESTINATIONS.map(item => item.href);
    for (const href of ["/studio/workflow", "/studio/ai/team", "/studio/ai/trace", "/studio/script-review", "/studio/music", "/studio/assets", "/studio/gpu", "/studio/lessons", "/trends", "/usage", "/settings/ai", "/studio/monitor", "/studio/ai"]) {
      expect(hrefs).toContain(href);
    }
  });
});

describe("AC-1: /usage thuộc tab Hệ thống", () => {
  it("AC-1 tab Kênh chỉ còn Hiệu quả kênh và Xu hướng", () => {
    const channel = MAIN_TABS.find(tab => tab.key === "channel");

    expect(channel?.children.map(child => child.href)).toEqual(["/studio/analytics", "/trends"]);
  });

  it("AC-1 /usage/... cũng thuộc Hệ thống", () => {
    expect(activeTabKey("/usage/anything")).toBe("system");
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

describe("AC-2: 4 nhóm ở tab Hệ thống", () => {
  const labelsOf = (groupLabel: string) => {
    const group = MORE_GROUPS.find(item => item.label === groupLabel);

    return MORE_DESTINATIONS.filter(item => item.group === group?.key).map(item => item.label);
  };

  it("AC-2 đúng 4 nhóm theo thứ tự", () => {
    expect(MORE_GROUPS.map(group => group.label)).toEqual(["Dây chuyền làm video", "Kho và thị trường", "Máy và hạn mức", "Học hỏi và cài đặt"]);
  });

  it("AC-2 mục của từng nhóm theo thứ tự, Hạn mức ở Máy và hạn mức", () => {
    expect(labelsOf("Dây chuyền làm video")).toEqual(["Quy trình", "Viết bằng web", "Kiểm kịch bản", "Kiểm video"]);
    expect(labelsOf("Kho và thị trường")).toEqual(["Thư viện ảnh", "Nhạc", "Xu hướng"]);
    expect(labelsOf("Máy và hạn mức")).toEqual(["Đội AI", "AI theo việc", "Theo dõi AI", "GPU", "Tình trạng hệ thống", "Hạn mức và chi phí"]);
    expect(labelsOf("Học hỏi và cài đặt")).toEqual(["Kinh nghiệm AI", "Đối thủ", "Cài đặt"]);
  });

  it("AC-2 mọi trang cũ có đúng một thẻ", () => {
    const hrefs = MORE_DESTINATIONS.map(item => item.href);

    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(hrefs).toHaveLength(16);
  });
});
