import { describe, expect, it } from "vitest";
import { NOW, rowOf } from "./__tests__/fixtures";
import { buildWritingStories } from "./story-card-model";
import { StoryStage } from "@/lib/story-flow/enums/StoryStage.enum";
import { StageState } from "@/lib/story-flow/enums/StageState.enum";
import { Urgency } from "@/lib/story-flow/enums/Urgency.enum";

const writing = (chapterId: number, words: number, updatedAt = NOW) => rowOf(
  { stage: StoryStage.Write, state: StageState.Running, urgency: Urgency.Machine, action: null },
  { chapterId, chapterNo: chapterId, words, updatedAt },
);

describe("buildWritingStories", () => {
  it("AC-13: chỉ lấy chương đang viết hoặc chờ viết, mới cập nhật trước, tối đa 3", () => {
    const rows = [writing(1, 100), writing(2, 200, new Date(NOW.getTime() + 1000)), writing(3, 300), writing(4, 400), rowOf()];

    const stories = buildWritingStories(rows, new Map(), new Map());

    expect(stories.map((story) => story.chapterNo)).toEqual([2, 1, 3]);
  });

  it("AC-13: có chữ thì hiện thanh từ/mục tiêu, phần trăm kẹp 100", () => {
    const stories = buildWritingStories([writing(1, 9800)], new Map([[1, 17000]]), new Map());

    expect(stories[0]).toMatchObject({ words: 9800, targetWords: 17000, percent: 58, wordsText: "9.800/17.000 từ" });
    expect(buildWritingStories([writing(1, 20000)], new Map([[1, 17000]]), new Map())[0]?.percent).toBe(100);
  });

  it("AC-13: chưa có chữ thì hiện điểm dàn ý nếu có, thiếu cả hai thì không bịa", () => {
    const withScore = buildWritingStories([writing(1, 0)], new Map(), new Map([[1, 82]]));
    const without = buildWritingStories([writing(1, 0)], new Map(), new Map());

    expect(withScore[0]).toMatchObject({ percent: null, outlineScore: { value: 82 } });
    expect(without[0]).toMatchObject({ percent: null, outlineScore: null });
  });
});
