import { describe, expect, it } from "vitest";
import { freshenBibleNames, lifeGivenName, lifeNameClashes, lifeStoryNames } from "./life-names";
import { lifeAvoidBlock, lifeAvoidFromStories } from "./life-anti-template";
import { installPromptPack, clearPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import { afterEach, beforeEach } from "vitest";

const character = (name: string) => ({ name, role: "r" });

describe("tên nhân vật không lặp trong 10 truyện gần nhất", () => {
  it("lifeGivenName bỏ danh xưng và lấy tên riêng cuối", () => {
    expect(lifeGivenName("Bà Hạnh")).toBe("hạnh");
    expect(lifeGivenName("Nguyễn Thị Hạnh")).toBe("hạnh");
  });

  it("lifeStoryNames lấy tên từ hồ sơ và từ tiêu đề sau danh xưng", () => {
    const names = lifeStoryNames({ title: "Bà Hạnh lặng lẽ rời đi", storyBible: { characters: [character("Bà Hạnh"), character("Lan")] } });
    expect(names.sort()).toEqual(["Hạnh", "Lan"]);
  });

  it("tiêu đề không có tên riêng không sinh tên giả; nhân vật không tên riêng không bị đổi", () => {
    expect(lifeStoryNames({ title: "Bà con xóm chợ" })).toEqual([]);
    expect(lifeStoryNames({ title: "Chuyện ông bán vé số" })).toEqual([]);
    expect(lifeStoryNames({ title: "Ba mươi năm" })).toEqual([]);
    expect(lifeStoryNames({ title: "bà Hạnh về quê" })).toEqual(["Hạnh"]);
    const bible = { characters: [character("Con trai"), character("Bà Hạnh")], note: "Mai con trai về." };
    const result = freshenBibleNames(bible, ["trai", "Hạnh"], "Tiêu đề", 0);
    expect(result.bible.characters[0].name).toBe("Con trai");
    expect(result.bible.note).toBe("Mai con trai về.");
  });

  it("lifeNameClashes bắt trùng theo tên riêng", () => {
    expect(lifeNameClashes(["Hạnh", "Mai"], ["Bà Hạnh"])).toEqual(["Hạnh"]);
  });

  it("freshenBibleNames đổi tất định tên trùng trong hồ sơ", () => {
    const bible = { characters: [character("Bà Hạnh"), character("Lan")], note: "Hạnh khóc. Hạnh im." };
    const first = freshenBibleNames(bible, ["Hạnh"], "Tiêu đề không có tên", 0);
    const again = freshenBibleNames(bible, ["Hạnh"], "Tiêu đề không có tên", 0);
    expect(first.bible.characters[0].name).not.toContain("Hạnh");
    expect(first.bible.note).not.toContain("Hạnh");
    expect(first.bible.characters[1].name).toBe("Lan");
    expect(first.renamed.Hạnh).toBeTruthy();
    expect(again).toEqual(first);
  });

  it("freshenBibleNames giữ nguyên và báo unresolved khi tên còn nằm trong tiêu đề", () => {
    const bible = { characters: [character("Bà Hạnh")] };
    const result = freshenBibleNames(bible, ["Hạnh"], "Bà Hạnh rời đi", 0);
    expect(result.bible).toEqual(bible);
    expect(result.unresolved).toEqual(["Hạnh"]);
  });
});

describe("khối KHÔNG DÙNG LẠI có tên", () => {
  beforeEach(() => installPromptPack(buildFixturePack()));
  afterEach(() => clearPromptPack());

  it("lifeAvoidFromStories gom tên từ tiêu đề + hồ sơ; khối prompt liệt kê tên", () => {
    const avoid = lifeAvoidFromStories([{ title: "Bà Hạnh rời đi", content: "Câu một. Câu hai.", storyBible: { characters: [character("Lan")] } }]);
    expect(avoid.stories[0].names?.sort()).toEqual(["Hạnh", "Lan"]);
    expect(lifeAvoidBlock(avoid)).toContain("[life.avoid_names_line] Hạnh, Lan");
  });
});
