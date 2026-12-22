import { describe, expect, it } from "vitest";
import type { StoryRow } from "./board";
import { StageState } from "./enums/StageState.enum";
import { StoryStage } from "./enums/StoryStage.enum";
import { Urgency } from "./enums/Urgency.enum";
import type { StoryFlow } from "./flow";
import { countOwnerTasks, describeChannelProgress, describeDeadline, describeTodaySummary, groupTodayRows } from "./today";

/** 12:00 giờ Việt Nam ngày 19/12/2026. */
const NOON_VN = new Date("2026-12-19T05:00:00Z");

/**
 * Hàng bảng tối thiểu với vòng đời tuỳ chỉnh.
 * @param flow - phần vòng đời khác mặc định
 * @returns hàng bảng
 */
function rowOf(flow: Partial<StoryFlow>): StoryRow {
  const baseFlow: StoryFlow = {
    stage: StoryStage.ReviewVideo, state: StageState.Waiting, stateLabel: "Chờ duyệt", reason: "lý do", action: { label: "Xem và duyệt", href: "/videos/1" },
    urgency: Urgency.Yours, isOverdue: false, doneStages: [], waitingForWebArt: false, publishAt: null,
  };

  return {
    chapterId: 1, chapterNo: 1, title: "t", seriesId: 1, seriesTitle: "s", channel: "lich-su", channelLabel: "Sử Ký", words: 0, videoId: 1,
    durationSec: null, youtubeVideoId: null, cover: null, flow: { ...baseFlow, ...flow }, updatedAt: NOON_VN,
  };
}

describe("groupTodayRows", () => {
  it("chia ba nhóm Gấp / Đến lượt bạn / Máy đang làm và bỏ chương đã đăng", () => {
    const urgent = rowOf({ urgency: Urgency.Urgent });
    const yours = rowOf({ urgency: Urgency.Yours });
    const machine = rowOf({ urgency: Urgency.Machine });
    const done = rowOf({ urgency: Urgency.Done });

    const groups = groupTodayRows([machine, done, yours, urgent]);

    expect(groups).toEqual({ urgent: [urgent], yours: [yours], machine: [machine] });
  });
});

describe("countOwnerTasks", () => {
  it("việc cần chủ kênh = Gấp + Đến lượt bạn, không tính máy đang làm", () => {
    const groups = groupTodayRows([rowOf({ urgency: Urgency.Urgent }), rowOf({ urgency: Urgency.Yours }), rowOf({ urgency: Urgency.Yours }), rowOf({ urgency: Urgency.Machine })]);

    expect(countOwnerTasks(groups)).toEqual({ owner: 3, urgent: 1 });
  });
});

describe("describeTodaySummary", () => {
  it("AC: nói số việc cần bạn và số việc gấp", () => {
    const groups = groupTodayRows([rowOf({ urgency: Urgency.Urgent }), rowOf({ urgency: Urgency.Yours })]);

    expect(describeTodaySummary(groups)).toBe("2 việc cần bạn, trong đó 1 việc gấp. Làm từ trên xuống là xong.");
  });

  it("không có việc gấp thì nói chưa có việc nào gấp", () => {
    const groups = groupTodayRows([rowOf({ urgency: Urgency.Yours })]);

    expect(describeTodaySummary(groups)).toBe("1 việc cần bạn, chưa có việc nào gấp. Làm từ trên xuống là xong.");
  });

  it("AC: hết việc thì nói hết việc", () => {
    expect(describeTodaySummary(groupTodayRows([rowOf({ urgency: Urgency.Machine })]))).toBe("Hết việc rồi, máy đang tự làm phần còn lại.");
  });
});

describe("describeDeadline", () => {
  it("AC: quá giờ hẹn thì chữ 'Quá hẹn HH:mm' và đánh dấu quá hẹn", () => {
    const publishAt = new Date("2026-12-19T12:00:00Z");
    const now = new Date("2026-12-19T13:00:00Z");

    expect(describeDeadline({ publishAt, isOverdue: true, stage: StoryStage.ReviewVideo }, now)).toEqual({ text: "Quá hẹn 19:00", isOverdue: true });
  });

  it("hẹn trong hôm nay thì 'Hẹn HH:mm nay'", () => {
    const publishAt = new Date("2026-12-19T12:00:00Z");

    expect(describeDeadline({ publishAt, isOverdue: false, stage: StoryStage.ReviewVideo }, NOON_VN)).toEqual({ text: "Hẹn 19:00 nay", isOverdue: false });
  });

  it("hẹn ngày khác thì kèm ngày/tháng", () => {
    const publishAt = new Date("2026-12-21T12:00:00Z");

    expect(describeDeadline({ publishAt, isOverdue: false, stage: StoryStage.ReviewVideo }, NOON_VN)).toEqual({ text: "Hẹn 19:00 21/12", isOverdue: false });
  });

  it("chờ duyệt video mà chưa hẹn giờ thì 'Chưa hẹn giờ'", () => {
    expect(describeDeadline({ publishAt: null, isOverdue: false, stage: StoryStage.ReviewVideo }, NOON_VN)).toEqual({ text: "Chưa hẹn giờ", isOverdue: false });
  });

  it("bước khác không có hạn thì để trống", () => {
    expect(describeDeadline({ publishAt: null, isOverdue: false, stage: StoryStage.Write }, NOON_VN)).toEqual({ text: "", isOverdue: false });
  });
});

describe("describeChannelProgress", () => {
  it("AC: một câu nhận xét kèm số còn thiếu và phần trăm hai thanh", () => {
    const progress = describeChannelProgress({ hours: 550, goalHours: 4000, subs: 19, goalSubs: 1000 });

    expect(progress.sentence).toBe("Còn thiếu 3.450 giờ xem và 981 người đăng ký tới mốc kiếm tiền.");
    expect(progress.hoursPercent).toBe(14);
    expect(progress.subsPercent).toBe(2);
  });

  it("đạt cả hai mốc", () => {
    const progress = describeChannelProgress({ hours: 4100, goalHours: 4000, subs: 1200, goalSubs: 1000 });

    expect(progress.sentence).toBe("Đã đủ cả hai mốc bật kiếm tiền.");
    expect(progress.hoursPercent).toBe(100);
    expect(progress.subsPercent).toBe(100);
  });

  it("chưa có số liệu thì nói chưa có và thanh về 0", () => {
    const progress = describeChannelProgress({ hours: null, goalHours: 4000, subs: null, goalSubs: 1000 });

    expect(progress.sentence).toBe("Chưa có số liệu giờ xem và người đăng ký.");
    expect(progress.hoursPercent).toBe(0);
    expect(progress.subsPercent).toBe(0);
  });

  it("AC-11: giờ xem chưa có số mà đăng ký có số → không coi giờ xem là 0, nói rõ phần chưa có", () => {
    const progress = describeChannelProgress({ hours: null, goalHours: 4000, subs: 19, goalSubs: 1000 });

    expect(progress.sentence).toBe("Còn thiếu 981 người đăng ký tới mốc kiếm tiền; chưa có số giờ xem.");
    expect(progress.sentence).not.toContain("4.000");
    expect(progress.hoursPercent).toBe(0);
    expect(progress.subsPercent).toBe(2);
  });

  it("AC-11: đăng ký chưa có số mà giờ xem có số → không coi đăng ký là 0", () => {
    const progress = describeChannelProgress({ hours: 550, goalHours: 4000, subs: null, goalSubs: 1000 });

    expect(progress.sentence).toBe("Còn thiếu 3.450 giờ xem tới mốc kiếm tiền; chưa có số người đăng ký.");
    expect(progress.sentence).not.toContain("1.000");
  });

  it("AC-11: phần có số đã đủ mốc, phần kia chưa có số → không báo thiếu", () => {
    const hoursOnly = describeChannelProgress({ hours: 4100, goalHours: 4000, subs: null, goalSubs: 1000 });
    const subsOnly = describeChannelProgress({ hours: null, goalHours: 4000, subs: 1200, goalSubs: 1000 });

    expect(hoursOnly.sentence).toBe("Đã đủ mốc giờ xem; chưa có số người đăng ký.");
    expect(subsOnly.sentence).toBe("Đã đủ mốc người đăng ký; chưa có số giờ xem.");
  });
});
