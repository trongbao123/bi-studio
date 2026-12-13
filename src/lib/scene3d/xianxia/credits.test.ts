import { describe, expect, it } from "vitest";
import { DRAGON_MODEL_CREDIT, dragonCreditLine } from "@/lib/scene3d/xianxia/credits";

describe("ghi công rồng CC-BY-4.0", () => {
  it("hằng số giữ đủ tiêu đề, tác giả, nguồn, giấy phép", () => {
    expect(DRAGON_MODEL_CREDIT).toMatchObject({
      title: "Lowpoly textured Chinese Dragon",
      author: "Khyoocumber",
      sourceUrl: "https://sketchfab.com/3d-models/lowpoly-textured-chinese-dragon-4021eb82c1964cb8bd7618a8b4117d8c",
      license: "CC-BY-4.0",
      licenseUrl: "http://creativecommons.org/licenses/by/4.0/",
    });
  });

  it("một dòng ghi công chứa mọi trường và nêu thay đổi", () => {
    const line = dragonCreditLine();
    for (const part of [DRAGON_MODEL_CREDIT.title, DRAGON_MODEL_CREDIT.author, DRAGON_MODEL_CREDIT.sourceUrl, DRAGON_MODEL_CREDIT.license, DRAGON_MODEL_CREDIT.licenseUrl, DRAGON_MODEL_CREDIT.changes]) {
      expect(line).toContain(part);
    }
    expect(line).not.toContain("\n");
  });
});
