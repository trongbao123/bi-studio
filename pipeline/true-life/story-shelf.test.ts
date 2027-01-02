import { describe, expect, it } from "vitest";
import { pickStory, shelfProblems, TRUE_STORIES, type TrueStory } from "./story-shelf";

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

    expect(pickStory({ stories, records: { a: { chapterId: 9 } } })?.key).toBe("b");
    expect(pickStory({ stories, records: {} })?.key).toBe("a");
    expect(pickStory({ stories: [], records: {} })).toBeNull();
  });

  it("AC-7: bỏ chuyện hỏng nội dung 3 lần, còn dưới 3 lần thì viết tiếp", () => {
    const stories = [story("a", GOOD), story("b", GOOD)];

    expect(pickStory({ stories, records: { a: { failures: 2 } } })?.key).toBe("a");
    expect(pickStory({ stories, records: { a: { failures: 3 } } })?.key).toBe("b");
  });

  it("AC-7: chuyện bị bỏ vì đứng quá nhiều lượt hoặc đã cất thì không viết lại", () => {
    const stories = [story("a", GOOD)];

    expect(pickStory({ stories, records: { a: { stalls: 99 } } })).toBeNull();
    expect(pickStory({ stories, records: { a: { chapterId: 1 } } })).toBeNull();
  });
});
