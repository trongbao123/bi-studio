import { describe, expect, it } from "vitest";
import { StageState } from "@/lib/story-flow/enums/StageState.enum";
import { StoryStage } from "@/lib/story-flow/enums/StoryStage.enum";
import { Urgency } from "@/lib/story-flow/enums/Urgency.enum";
import { TaskTab } from "./enums/TaskTab.enum";
import { defaultTaskTab, filterTaskTab, taskAge, taskTabOf, taskTabs } from "./task-tabs";
import { DAY_MS, HOUR_MS, NOW, rowOf } from "./__tests__/fixtures";

const STUCK_RENDER = rowOf({ stage: StoryStage.Render, state: StageState.Waiting, stateLabel: "Cần sửa", urgency: Urgency.Urgent }, { chapterId: 1 });
const LOGIN_BLOCKED = rowOf({ stage: StoryStage.Render, state: StageState.Blocked, urgency: Urgency.Urgent }, { chapterId: 2 });
const UPLOAD_FAILED = rowOf({ stage: StoryStage.Publish, state: StageState.Blocked, urgency: Urgency.Urgent }, { chapterId: 3 });
const WEB_ART = rowOf({ stage: StoryStage.Render, state: StageState.Waiting, urgency: Urgency.Yours, waitingForWebArt: true }, { chapterId: 4 });
const REVIEW_STORY = rowOf({ stage: StoryStage.ReviewStory, urgency: Urgency.Yours }, { chapterId: 5 });
const OUTLINE = rowOf({ stage: StoryStage.Outline, urgency: Urgency.Yours }, { chapterId: 6 });
const REVIEW_VIDEO = rowOf({ stage: StoryStage.ReviewVideo, urgency: Urgency.Yours }, { chapterId: 7 });
const REVIEW_VIDEO_LATE = rowOf({ stage: StoryStage.ReviewVideo, urgency: Urgency.Urgent, isOverdue: true }, { chapterId: 8 });
const MACHINE = rowOf({ stage: StoryStage.Render, state: StageState.Running, urgency: Urgency.Machine, action: null }, { chapterId: 9 });
const DONE = rowOf({ stage: StoryStage.Publish, state: StageState.Done, urgency: Urgency.Done }, { chapterId: 10 });

describe("taskTabOf — map stage/urgency sang tab", () => {
  it("AC-6: video bị giữ cần sửa, máy chờ đăng nhập lại, chờ vẽ ảnh web, đăng lỗi → Gỡ kẹt", () => {
    expect(taskTabOf(STUCK_RENDER)).toBe(TaskTab.Fix);
    expect(taskTabOf(LOGIN_BLOCKED)).toBe(TaskTab.Fix);
    expect(taskTabOf(WEB_ART)).toBe(TaskTab.Fix);
    expect(taskTabOf(UPLOAD_FAILED)).toBe(TaskTab.Fix);
  });

  it("AC-6: duyệt dàn ý và duyệt truyện → Duyệt truyện; xem video đã dựng → Duyệt video", () => {
    expect(taskTabOf(OUTLINE)).toBe(TaskTab.ReviewStory);
    expect(taskTabOf(REVIEW_STORY)).toBe(TaskTab.ReviewStory);
    expect(taskTabOf(REVIEW_VIDEO)).toBe(TaskTab.ReviewVideo);
    expect(taskTabOf(REVIEW_VIDEO_LATE)).toBe(TaskTab.ReviewVideo);
  });

  it("AC-6: việc máy tự làm → Máy đang làm; chương đã đăng không thuộc tab nào", () => {
    expect(taskTabOf(MACHINE)).toBe(TaskTab.Machine);
    expect(taskTabOf(DONE)).toBeNull();
  });
});

describe("taskTabs", () => {
  const rows = [STUCK_RENDER, LOGIN_BLOCKED, REVIEW_STORY, REVIEW_VIDEO_LATE, REVIEW_VIDEO, MACHINE, DONE];

  it("AC-6: bốn tab theo thứ tự, mỗi tab có số đếm loại trừ nhau, chương đã đăng không đếm", () => {
    const summary = taskTabs(rows);

    expect(summary.map((tab) => tab.tab)).toEqual([TaskTab.Fix, TaskTab.ReviewStory, TaskTab.ReviewVideo, TaskTab.Machine]);
    expect(summary.map((tab) => tab.count)).toEqual([2, 1, 2, 1]);
  });

  it("AC-6: chấm đỏ chỉ ở tab chứa việc gấp; tab Máy không bao giờ có chấm đỏ", () => {
    const summary = taskTabs(rows);

    expect(summary.map((tab) => tab.hasUrgent)).toEqual([true, false, true, false]);
  });

  it("AC-6: mỗi tab có một dòng gợi ý trách nhiệm", () => {
    const hints = taskTabs([]).map((tab) => tab.hint);

    expect(hints.every((hint) => hint.length > 0)).toBe(true);
  });
});

describe("filterTaskTab", () => {
  it("AC-6: chỉ giữ dòng của tab, việc gấp xếp đầu, cùng độ gấp giữ thứ tự cũ", () => {
    const yoursFirst = rowOf({ stage: StoryStage.ReviewVideo, urgency: Urgency.Yours }, { chapterId: 20 });
    const urgentSecond = rowOf({ stage: StoryStage.ReviewVideo, urgency: Urgency.Urgent }, { chapterId: 21 });
    const yoursThird = rowOf({ stage: StoryStage.ReviewVideo, urgency: Urgency.Yours }, { chapterId: 22 });

    const shown = filterTaskTab([yoursFirst, urgentSecond, yoursThird, MACHINE], TaskTab.ReviewVideo);

    expect(shown.map((row) => row.chapterId)).toEqual([21, 20, 22]);
  });
});

describe("defaultTaskTab", () => {
  it("AC-6: tab đầu tiên có việc gấp", () => {
    expect(defaultTaskTab([REVIEW_STORY, REVIEW_VIDEO_LATE])).toBe(TaskTab.ReviewVideo);
  });

  it("AC-6: không có gấp thì tab đầu có việc, kể cả tab Máy", () => {
    expect(defaultTaskTab([REVIEW_VIDEO, REVIEW_STORY])).toBe(TaskTab.ReviewStory);
    expect(defaultTaskTab([MACHINE])).toBe(TaskTab.Machine);
  });

  it("AC-6: hết việc thì tab Gỡ kẹt", () => {
    expect(defaultTaskTab([DONE])).toBe(TaskTab.Fix);
  });
});

describe("taskAge", () => {
  const at = (ms: number) => new Date(NOW.getTime() - ms);

  it("AC-7: dưới 24 giờ là mới; đúng 24 giờ thì không", () => {
    expect(taskAge(rowOf({}, { updatedAt: at(23 * HOUR_MS + 59 * 60_000) }), NOW)).toMatchObject({ text: "23 giờ", isNew: true });
    expect(taskAge(rowOf({}, { updatedAt: at(24 * HOUR_MS) }), NOW)).toMatchObject({ text: "1 ngày", isNew: false });
  });

  it("AC-7: dưới 1 giờ ghi phút; vừa cập nhật ghi 'Vừa xong'", () => {
    expect(taskAge(rowOf({}, { updatedAt: at(30 * 60_000) }), NOW).text).toBe("30 phút");
    expect(taskAge(rowOf({}, { updatedAt: at(20_000) }), NOW).text).toBe("Vừa xong");
  });

  it("AC-7: việc không gấp từ 4 ngày là cũ; 3 ngày 23 giờ chưa cũ", () => {
    expect(taskAge(rowOf({}, { updatedAt: at(4 * DAY_MS) }), NOW).isOld).toBe(true);
    expect(taskAge(rowOf({}, { updatedAt: at(4 * DAY_MS - HOUR_MS) }), NOW).isOld).toBe(false);
  });

  it("AC-7: việc gấp không bao giờ bị coi là cũ dù lâu", () => {
    expect(taskAge(rowOf({ urgency: Urgency.Urgent }, { updatedAt: at(9 * DAY_MS) }), NOW).isOld).toBe(false);
  });
});
