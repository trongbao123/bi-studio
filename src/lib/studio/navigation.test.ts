import { describe, expect, it } from "vitest";
import { STUDIO_SECTIONS, WORKSPACE_GROUPS, WORKSPACE_PRIMARY, sectionOf } from "./navigation";

describe("Studio menu", () => {
  it("is one flat menu with no collapsible group", () => {
    expect(WORKSPACE_GROUPS).toEqual([]);
    expect(WORKSPACE_PRIMARY.map(link => link.label)).toEqual(["Tổng quan", "Video", "Truyện", "Phân tích", "Thư viện", "Hệ thống", "Cài đặt"]);
  });

  it("every remaining tool page belongs to exactly one section", () => {
    const pages = ["/studio/crew", "/studio/tasks", "/studio/edit", "/studio/assets", "/studio/music", "/trends", "/studio/monitor", "/studio/resources", "/studio/gpu", "/studio/workflow", "/studio/lessons", "/studio/rivals", "/usage", "/studio/analytics", "/settings/ai"];
    for (const page of pages) expect(sectionOf(page), page).toBeDefined();
    const tabPaths = STUDIO_SECTIONS.flatMap(section => section.tabs.map(tab => tab.path));
    expect(new Set(tabPaths).size).toBe(tabPaths.length);
  });

  it("AC-8 mục thư viện bản xuất mang nhãn Xưởng phim", () => {
    const library = STUDIO_SECTIONS.find(section => section.label === "Thư viện");
    expect(library?.tabs.find(tab => tab.path === "/studio/edit")?.label).toBe("Xưởng phim");
  });

  it("Nhạc AI nằm trong nhóm Thư viện, ngay sau Tài nguyên", () => {
    const library = STUDIO_SECTIONS.find(section => section.label === "Thư viện");
    expect(library?.tabs.map(tab => tab.path)).toEqual(["/studio/edit", "/studio/assets", "/studio/music"]);
    expect(library?.tabs.find(tab => tab.path === "/studio/music")?.label).toBe("Nhạc AI");
  });

  it.each([
    ["/studio/edit/12", "Thư viện"], ["/studio/music", "Thư viện"], ["/studio/gpu", "Hệ thống"], ["/trends", "Phân tích"], ["/settings/ai", "Cài đặt"], ["/videos", undefined],
  ])("%s → %s", (path, label) => expect(sectionOf(path)?.label).toBe(label));
});
