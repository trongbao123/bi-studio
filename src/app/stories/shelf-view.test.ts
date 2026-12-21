import { describe, expect, it } from "vitest";
import type { StoryRow } from "@/lib/story-flow/board";
import { StageState } from "@/lib/story-flow/enums/StageState.enum";
import { StoryStage } from "@/lib/story-flow/enums/StoryStage.enum";
import { Urgency } from "@/lib/story-flow/enums/Urgency.enum";
import { ProgressBucket } from "./enums/ProgressBucket.enum";
import { StoryTab } from "./enums/StoryTab.enum";
import { ShelfFilter } from "./enums/ShelfFilter.enum";
import { averageScore, coverUrlOf, kanbanBucketOf, matchesShelfFilter, progressOf, tabCounts, tabOf, viewsBySeries } from "./shelf-view";

/**
 * Hàng mẫu theo bước và độ gấp.
 * @param id - chương
 * @param stage - bước đang dừng
 * @param urgency - nhóm gấp
 * @returns hàng bảng
 */
function row(id: number, stage: StoryStage, urgency: Urgency): StoryRow {
  const flow = { stage, state: StageState.Todo, stateLabel: "", reason: "", action: null, urgency, isOverdue: false, doneStages: [], waitingForWebArt: false, publishAt: null };

  return { chapterId: id, chapterNo: id, title: "T", seriesId: 1, seriesTitle: "B", channel: "chuyen-doi", channelLabel: "K", words: 0, videoId: null, durationSec: null, cover: null, flow, updatedAt: new Date(0) };
}

const MIXED = [
  row(1, StoryStage.Publish, Urgency.Done), row(2, StoryStage.Render, Urgency.Machine), row(3, StoryStage.ReviewStory, Urgency.Yours),
  row(4, StoryStage.ReviewVideo, Urgency.Urgent), row(5, StoryStage.Write, Urgency.Machine), row(6, StoryStage.Outline, Urgency.Yours),
];

describe("AC-3 tab loại trừ nhau", () => {
  it("mỗi chương đúng một tab, Tất cả bằng tổng ba tab", () => {
    const counts = tabCounts(MIXED);

    expect(counts[StoryTab.Mine] + counts[StoryTab.Machine] + counts[StoryTab.Done]).toBe(MIXED.length);
    expect(counts[StoryTab.All]).toBe(MIXED.length);
    expect(counts).toMatchObject({ [StoryTab.Mine]: 3, [StoryTab.Machine]: 2, [StoryTab.Done]: 1 });
    expect(MIXED.map(tabOf)).toEqual([StoryTab.Done, StoryTab.Machine, StoryTab.Mine, StoryTab.Mine, StoryTab.Machine, StoryTab.Mine]);
  });
});

describe("AC-4 thanh tiến độ 5 trạng thái", () => {
  it("mỗi chương rơi đúng một ô và tổng bằng số chương", () => {
    const progress = progressOf(MIXED);

    expect(progress).toEqual({ [ProgressBucket.Published]: 1, [ProgressBucket.Rendering]: 1, [ProgressBucket.Review]: 2, [ProgressBucket.Writing]: 1, [ProgressBucket.Outline]: 1 });
    expect(Object.values(progress).reduce((sum, count) => sum + count, 0)).toBe(MIXED.length);
  });
});

describe("AC-5 bìa truyện", () => {
  it("có thumbnail thì trả đường dẫn kèm phiên bản, không thì null", () => {
    expect(coverUrlOf({ coverVideoId: 7, coverVersion: 9 })).toBe("/api/videos/7/thumbnail.jpg?v=9");
    expect(coverUrlOf({ coverVideoId: null, coverVersion: null })).toBeNull();
  });
});

describe("AC-7 điểm Doctor trung bình", () => {
  it("trung bình làm tròn, rỗng thì null", () => {
    expect(averageScore([83, 66, 88])).toBe(79);
    expect(averageScore([])).toBeNull();
  });
});

describe("AC-11 chip lọc Kệ", () => {
  const needMine = [row(1, StoryStage.ReviewStory, Urgency.Yours)];
  const allDone = [row(2, StoryStage.Publish, Urgency.Done)];

  it("mỗi chip giữ đúng bộ", () => {
    expect(matchesShelfFilter(ShelfFilter.All, { autopilot: false, total: 1 }, allDone)).toBe(true);
    expect(matchesShelfFilter(ShelfFilter.Mine, { autopilot: true, total: 1 }, needMine)).toBe(true);
    expect(matchesShelfFilter(ShelfFilter.Mine, { autopilot: true, total: 1 }, allDone)).toBe(false);
    expect(matchesShelfFilter(ShelfFilter.Autowrite, { autopilot: true, total: 1 }, allDone)).toBe(true);
    expect(matchesShelfFilter(ShelfFilter.Paused, { autopilot: false, total: 1 }, allDone)).toBe(true);
    expect(matchesShelfFilter(ShelfFilter.Done, { autopilot: false, total: 1 }, allDone)).toBe(true);
    expect(matchesShelfFilter(ShelfFilter.Done, { autopilot: false, total: 2 }, allDone)).toBe(false);
    expect(matchesShelfFilter(ShelfFilter.Done, { autopilot: false, total: 0 }, [])).toBe(false);
  });
});

describe("AC-12 lượt xem 28 ngày theo bộ", () => {
  const insight = (views: number | null) => ({ channel: null, views, impressions: null, ctr: null, avgViewPct: null, min2: null, min5: null, at: 0 });

  it("cộng lượt xem video của bộ, bỏ video thiếu số", () => {
    const refs = [{ seriesId: 1, youtubeVideoId: "a" }, { seriesId: 1, youtubeVideoId: "b" }, { seriesId: 1, youtubeVideoId: "c" }, { seriesId: 2, youtubeVideoId: "d" }];
    const views = viewsBySeries(refs, { a: insight(100), b: insight(null), d: insight(7) });

    expect(views.get(1)).toBe(100);
    expect(views.get(2)).toBe(7);
    expect(viewsBySeries([{ seriesId: 3, youtubeVideoId: "x" }], {}).get(3)).toBeUndefined();
  });
});

describe("AC-13 cột Kanban Đang viết", () => {
  it("chương đang có lượt viết vào Đang viết, còn lại theo nhãn bước", () => {
    expect(kanbanBucketOf("Dàn ý", true)).toBe(ProgressBucket.Writing);
    expect(kanbanBucketOf("Dàn ý", false)).toBe(ProgressBucket.Outline);
    expect(kanbanBucketOf("Chờ duyệt chương", false)).toBe(ProgressBucket.Review);
    expect(kanbanBucketOf("Đã đăng", false)).toBe(ProgressBucket.Published);
    expect(kanbanBucketOf("nhãn lạ", false)).toBe(ProgressBucket.Outline);
  });
});
