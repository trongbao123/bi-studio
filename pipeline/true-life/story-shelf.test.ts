import { describe, expect, it } from "vitest";
import { isShelfChanged, pickStory, shelfProblems, TRUE_STORIES, type TrueStory } from "./story-shelf";

const story = (key: string, sources: string[]): TrueStory => ({ key, title: `Chuyện ${key}`, summary: "Tóm tắt", cautions: "Nói chung chung chỗ báo ghi lệch.", sources });
const GOOD = ["https://bao-mot.vn/a", "https://bao-mot.vn/b", "https://bao-hai.com.vn/c"];

describe("danh sách chuyện thật", () => {
  it("AC-2: nhận chuyện đủ 3 bài từ 2 trang, danh sách đang giao hợp lệ", () => {
    expect(shelfProblems([story("a", GOOD)])).toEqual([]);
    expect(shelfProblems(TRUE_STORIES)).toEqual([]);
    expect(TRUE_STORIES).toHaveLength(12);
    expect(TRUE_STORIES.filter(({ cautions }) => !cautions)).toEqual([]);
  });

  it("AC-2: trả lại chuyện thiếu bài, thiếu trang, không https hoặc trùng key", () => {
    expect(shelfProblems([story("a", GOOD.slice(0, 2))])).not.toEqual([]);
    expect(shelfProblems([story("a", ["https://bao-mot.vn/a", "https://www.bao-mot.vn/b", "https://m.bao-mot.vn/c"])])).not.toEqual([]);
    expect(shelfProblems([story("a", [...GOOD, "http://bao-ba.vn/d"])])).not.toEqual([]);
    expect(shelfProblems([story("a", GOOD), story("a", GOOD)])).not.toEqual([]);
    expect(shelfProblems([{ ...story("a", GOOD), cautions: "  " }])).not.toEqual([]);
  });

  it("AC-1: chọn chuyện đầu tiên chưa kể", () => {
    const stories = [story("a", GOOD), story("b", GOOD)];

    expect(pickStory(stories, { a: { chapterId: 9 } })?.key).toBe("b");
    expect(pickStory(stories, {})?.key).toBe("a");
    expect(pickStory([], {})).toBeNull();
  });

  it("AC-7: bỏ chuyện hỏng nội dung 3 lần, còn dưới 3 lần thì viết tiếp", () => {
    const stories = [story("a", GOOD), story("b", GOOD)];

    expect(pickStory(stories, { a: { failures: 2 } })?.key).toBe("a");
    expect(pickStory(stories, { a: { failures: 3 } })?.key).toBe("b");
  });
});

describe("đổi bài nguồn trên kệ", () => {
  const story: TrueStory = { key: "a", title: "A", summary: "A", sources: ["https://a.vn/2"], cautions: "Không bịa" };

  it("AC-7: chuyện bị bỏ được mở lại khi bài nguồn khác lúc bị bỏ", () => {
    const record = { stalls: 99, shelfSources: ["https://a.vn/1"] };

    expect(isShelfChanged(story, record)).toBe(true);
    expect(pickStory([story], { a: record })).toBe(story);
  });

  it("AC-7: bài nguồn y nguyên hoặc chưa ghi thì vẫn bỏ; chuyện đã cất thì không mở lại", () => {
    expect(pickStory([story], { a: { stalls: 99, shelfSources: story.sources } })).toBeNull();
    expect(pickStory([story], { a: { stalls: 99 } })).toBeNull();
    expect(pickStory([story], { a: { chapterId: 1, shelfSources: ["https://a.vn/1"] } })).toBeNull();
  });
});
