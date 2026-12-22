import { describe, expect, it } from "vitest";
import { StoryStage } from "@/lib/story-flow/enums/StoryStage.enum";
import { Urgency } from "@/lib/story-flow/enums/Urgency.enum";
import { HOUR_MS, NOW, rowOf } from "./__tests__/fixtures";
import { pickPrimaryAction } from "./primary-action";

const action = (label: string, href: string) => ({ label, href });

describe("pickPrimaryAction", () => {
  it("AC-2: việc gấp quá hạn đứng trước việc gấp chưa quá hạn dù hẹn sớm hơn", () => {
    const soon = rowOf({ urgency: Urgency.Urgent, publishAt: new Date(NOW.getTime() + HOUR_MS), action: action("Xem lỗi", "/videos/1") }, { chapterNo: 10 });
    const late = rowOf({ urgency: Urgency.Urgent, isOverdue: true, publishAt: new Date(NOW.getTime() - HOUR_MS), action: action("Sửa", "/chapters/2") }, { chapterNo: 11 });

    expect(pickPrimaryAction([soon, late])).toEqual({ label: "Sửa · Ch.11", href: "/chapters/2" });
  });

  it("AC-2: cùng nhóm thì publishAt sớm hơn trước, việc không có giờ hẹn xếp sau", () => {
    const noTime = rowOf({ urgency: Urgency.Urgent, publishAt: null, action: action("A", "/a") }, { chapterNo: 1 });
    const later = rowOf({ urgency: Urgency.Urgent, publishAt: new Date(NOW.getTime() + 5 * HOUR_MS), action: action("B", "/b") }, { chapterNo: 2 });
    const sooner = rowOf({ urgency: Urgency.Urgent, publishAt: new Date(NOW.getTime() + HOUR_MS), action: action("C", "/c") }, { chapterNo: 3 });

    expect(pickPrimaryAction([noTime, later, sooner]).href).toBe("/c");
  });

  it("AC-2: cùng giờ hẹn thì cập nhật mới hơn trước", () => {
    const older = rowOf({ urgency: Urgency.Urgent, action: action("A", "/a") }, { chapterNo: 1, updatedAt: new Date(NOW.getTime() - 5 * HOUR_MS) });
    const newer = rowOf({ urgency: Urgency.Urgent, action: action("B", "/b") }, { chapterNo: 2, updatedAt: NOW });

    expect(pickPrimaryAction([older, newer]).href).toBe("/b");
  });

  it("AC-2: việc gấp không có nút bị bỏ qua", () => {
    const noAction = rowOf({ urgency: Urgency.Urgent, action: null }, { chapterNo: 1 });
    const yours = rowOf({ urgency: Urgency.Yours, action: action("Đọc và duyệt", "/chapters/9") }, { chapterNo: 9, chapterId: 9 });

    expect(pickPrimaryAction([noAction, yours])).toEqual({ label: "Đọc và duyệt · Ch.9", href: "/chapters/9" });
  });

  it("AC-2: không gấp thì lấy việc của bạn đầu tiên theo thứ tự đầu vào", () => {
    const first = rowOf({ urgency: Urgency.Yours, stage: StoryStage.ReviewStory, action: action("Đọc", "/x") }, { chapterNo: 4 });
    const second = rowOf({ urgency: Urgency.Yours, action: action("Xem", "/y") }, { chapterNo: 5 });

    expect(pickPrimaryAction([first, second]).label).toBe("Đọc · Ch.4");
  });

  it("AC-2: hết việc thì Viết truyện mới", () => {
    expect(pickPrimaryAction([])).toEqual({ label: "Viết truyện mới", href: "/series/new" });
    expect(pickPrimaryAction([rowOf({ urgency: Urgency.Machine, action: null })]).href).toBe("/series/new");
  });
});
