import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import type { LifeStoryBible } from "./life-bible";
import { LIFE_STORY_NAME_FALLBACK } from "./constants/life-rival.constant";
import { lifeStoryNameOf, titleInBodyIssues } from "./life-story-name";

beforeEach(() => installPromptPack(buildFixturePack()));
afterEach(() => installPromptPack(buildFixturePack()));

const TITLE = "Con Dâu Bán Bánh Tét Mẹ Chồng Gói Rồi Giữ Hết Tiền, Bà Nghỉ Tuần Trước Tết";
const bibleWith = (storyName: string | undefined) => ({ storyName, sourceKey: "k" }) as unknown as LifeStoryBible;

describe("LIFE-STORY-NAME lifeStoryNameOf", () => {
  it("dùng tên truyện Architect sinh trong hồ sơ", () => {
    expect(lifeStoryNameOf({ title: TITLE, storyBible: bibleWith("Tuổi già, giữ tiền phòng thân") })).toBe("Tuổi già, giữ tiền phòng thân");
  });

  it.each([
    ["thiếu tên", undefined],
    ["quá ngắn (2 chữ)", "Tiền phòng"],
    ["quá dài (10 chữ)", "một hai ba bốn năm sáu bảy tám chín mười"],
    ["trùng tiêu đề từ 5 chữ liền", "Mẹ Chồng Gói Rồi Giữ Hết Tiền"],
  ])("%s → rơi về tên tất định", (_label, name) => {
    expect(lifeStoryNameOf({ title: TITLE, storyBible: bibleWith(name) })).toBe(LIFE_STORY_NAME_FALLBACK);
  });

  it("không có hồ sơ → tên tất định, khác tiêu đề", () => {
    const name = lifeStoryNameOf({ title: TITLE, storyBible: null });
    expect(name).toBe(LIFE_STORY_NAME_FALLBACK);
    expect(name).not.toBe(TITLE);
  });
});

describe("LIFE-STORY-NAME titleInBodyIssues", () => {
  const body = (sentence: string) => `Bà Lành ngồi bên hiên. ${sentence} Trời đã tối hẳn.`;

  it("thân chứa nguyên tiêu đề (khác hoa thường, NFD) → một lỗi", () => {
    const spoken = TITLE.toLowerCase().normalize("NFD");
    expect(titleInBodyIssues(body(`Mời quý vị cùng lắng nghe câu chuyện mang tên ${spoken}.`), TITLE)).toHaveLength(1);
  });

  it("trùng 5 chữ liên tiếp của tiêu đề → lỗi", () => {
    expect(titleInBodyIssues(body("Bà gói rồi giữ hết tiền."), TITLE)).toHaveLength(1);
  });

  it("trùng tối đa 4 chữ liên tiếp → được phép", () => {
    expect(titleInBodyIssues(body("Bà phải nghỉ tuần trước Tết vì đau lưng."), TITLE)).toEqual([]);
  });

  it("thiếu tiêu đề → không lỗi", () => {
    expect(titleInBodyIssues(body("Bất kỳ câu nào."), "")).toEqual([]);
  });
});
