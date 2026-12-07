import { describe, expect, it } from "vitest";
import { STUDIO_SECTIONS, WORKSPACE_GROUPS, sectionOf } from "./navigation";

describe("Studio sections", () => {
  it("collapses the advanced menu to five sections", () => {
    expect(WORKSPACE_GROUPS[0].links.map(link => link.label)).toEqual(["Sản xuất", "Cần xử lý", "Xưởng dựng", "Chi phí & GPU", "Cấu hình AI"]);
  });

  it("every former page still belongs to exactly one section", () => {
    const pages = ["/studio", "/studio/crew", "/studio/inbox", "/studio/pipeline", "/studio/tasks", "/studio/approvals", "/studio/edit", "/studio/assets", "/trends", "/studio/monitor", "/studio/resources", "/studio/gpu", "/studio/workflow", "/studio/lessons", "/usage", "/studio/analytics"];
    for (const page of pages) expect(sectionOf(page), page).toBeDefined();
    const tabPaths = STUDIO_SECTIONS.flatMap(section => section.tabs.map(tab => tab.path));
    expect(new Set(tabPaths).size).toBe(tabPaths.length);
  });

  it.each([
    ["/studio", "Sản xuất"], ["/studio/pipeline/10096", "Sản xuất"], ["/studio/edit/12", "Xưởng dựng"],
    ["/studio/gpu", "Chi phí & GPU"], ["/trends", "Phân tích"], ["/videos", undefined],
  ])("%s → %s", (path, label) => expect(sectionOf(path)?.label).toBe(label));
});
