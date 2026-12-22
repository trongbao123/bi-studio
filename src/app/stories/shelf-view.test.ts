import { describe, expect, it } from "vitest";
import type { StoryRow } from "@/lib/story-flow/board";
import { StageState } from "@/lib/story-flow/enums/StageState.enum";
import { StoryStage } from "@/lib/story-flow/enums/StoryStage.enum";
import { Urgency } from "@/lib/story-flow/enums/Urgency.enum";
import { ProgressBucket } from "./enums/ProgressBucket.enum";
import { StoryTab } from "./enums/StoryTab.enum";
import { ShelfFilter } from "./enums/ShelfFilter.enum";
import { averageScore, coverUrlOf, insightsBySeries, kanbanBucketOf, matchesShelfFilter, needsOwner, progressFromBuckets, progressOf, tabCounts, tabOf } from "./shelf-view";

/**
 * Hàng mẫu theo bước và độ gấp.
 * @param id - chương
 * @param stage - bước đang dừng
 * @param urgency - nhóm gấp
 * @returns hàng bảng
 */
function row(id: number, stage: StoryStage, urgency: Urgency): StoryRow {
  const flow = { stage, state: StageState.Todo, stateLabel: "", reason: "", action: null, urgency, isOverdue: false, doneStages: [], waitingForWebArt: false, publishAt: null };

  return { chapterId: id, chapterNo: id, title: "T", seriesId: 1, seriesTitle: "B", channel: "chuyen-doi", channelLabel: "K", words: 0, videoId: null, durationSec: null, youtubeVideoId: null, cover: null, flow, updatedAt: new Date(0) };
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

describe("AC-12 lượt xem, CTR, giữ chân theo bộ", () => {
  const insight = (patch: { views?: number | null; impressions?: number | null; ctr?: number | null; min2?: number | null }) => ({ channel: null, views: null, impressions: null, ctr: null, avgViewPct: null, min2: null, min5: null, at: 0, ...patch });

  it("cộng lượt xem theo id YouTube duy nhất, bỏ video thiếu số", () => {
    const refs = [{ seriesId: 1, youtubeVideoId: "a" }, { seriesId: 1, youtubeVideoId: "a" }, { seriesId: 1, youtubeVideoId: "b" }, { seriesId: 2, youtubeVideoId: "d" }];
    const result = insightsBySeries(refs, { a: insight({ views: 100 }), b: insight({ views: null }), d: insight({ views: 7 }) });

    expect(result.get(1)?.views).toBe(100);
    expect(result.get(2)?.views).toBe(7);
    expect(insightsBySeries([{ seriesId: 3, youtubeVideoId: "x" }], {}).get(3)).toBeUndefined();
  });

  it("CTR theo lượt hiển thị, giữ chân phút 2 là trung bình; thiếu số thì null", () => {
    const refs = [{ seriesId: 1, youtubeVideoId: "a" }, { seriesId: 1, youtubeVideoId: "b" }];
    const result = insightsBySeries(refs, { a: insight({ views: 1, impressions: 1000, ctr: 4, min2: 40 }), b: insight({ views: 1, impressions: 3000, ctr: 2, min2: 50 }) });

    expect(result.get(1)).toEqual({ views: 2, ctr: 2.5, min2: 45 });
    expect(insightsBySeries([{ seriesId: 1, youtubeVideoId: "a" }], { a: insight({ views: 5 }) }).get(1)).toEqual({ views: 5, ctr: null, min2: null });
  });
});

describe("AC-13 cột Kanban theo trạng thái, không theo nhãn", () => {
  const video = (status: "queued" | "rendering" | "failed" | "awaiting_approval" | "held" | "ready" | "published", uploadStatus: "none" | "failed" = "none") => ({ status, uploadStatus });

  it("chương đang có lượt viết vào Đang viết", () => {
    expect(kanbanBucketOf({ chapterStatus: "outline", video: null, isWriting: true })).toBe(ProgressBucket.Writing);
  });

  it("chưa có video: theo trạng thái chương", () => {
    expect(kanbanBucketOf({ chapterStatus: "outline", video: null, isWriting: false })).toBe(ProgressBucket.Outline);
    expect(kanbanBucketOf({ chapterStatus: "draft", video: null, isWriting: false })).toBe(ProgressBucket.Review);
    expect(kanbanBucketOf({ chapterStatus: "approved", video: null, isWriting: false })).toBe(ProgressBucket.Rendering);
  });

  it("có video: theo trạng thái video", () => {
    expect(kanbanBucketOf({ chapterStatus: "approved", video: video("published"), isWriting: false })).toBe(ProgressBucket.Published);
    expect(kanbanBucketOf({ chapterStatus: "approved", video: video("awaiting_approval"), isWriting: false })).toBe(ProgressBucket.Review);
    expect(kanbanBucketOf({ chapterStatus: "approved", video: video("held"), isWriting: false })).toBe(ProgressBucket.Review);
    expect(kanbanBucketOf({ chapterStatus: "approved", video: video("rendering"), isWriting: false })).toBe(ProgressBucket.Rendering);
    expect(kanbanBucketOf({ chapterStatus: "approved", video: video("failed"), isWriting: false })).toBe(ProgressBucket.Rendering);
    expect(kanbanBucketOf({ chapterStatus: "approved", video: video("ready"), isWriting: false })).toBe(ProgressBucket.Rendering);
  });
});

describe("AC-14 chỉ việc cần tôi trên trang bộ", () => {
  it("chương nháp, video chờ duyệt hoặc lỗi cần chủ kênh; còn lại thì không", () => {
    expect(needsOwner({ chapterStatus: "draft", video: null })).toBe(true);
    expect(needsOwner({ chapterStatus: "approved", video: { status: "awaiting_approval", uploadStatus: "none" } })).toBe(true);
    expect(needsOwner({ chapterStatus: "approved", video: { status: "failed", uploadStatus: "none" } })).toBe(true);
    expect(needsOwner({ chapterStatus: "approved", video: { status: "published", uploadStatus: "failed" } })).toBe(true);
    expect(needsOwner({ chapterStatus: "outline", video: null })).toBe(false);
    expect(needsOwner({ chapterStatus: "approved", video: { status: "rendering", uploadStatus: "none" } })).toBe(false);
  });
});

describe("AC-4 tiến độ từ danh sách cột", () => {
  it("đếm đủ năm ô, tổng bằng số chương", () => {
    const buckets = [ProgressBucket.Published, ProgressBucket.Published, ProgressBucket.Writing, ProgressBucket.Outline];

    expect(progressFromBuckets(buckets)).toEqual({ [ProgressBucket.Published]: 2, [ProgressBucket.Rendering]: 0, [ProgressBucket.Review]: 0, [ProgressBucket.Writing]: 1, [ProgressBucket.Outline]: 1 });
  });
});
