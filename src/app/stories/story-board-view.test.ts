import { describe, expect, it } from "vitest";
import type { StoryRow } from "@/lib/story-flow/board";
import { StageState } from "@/lib/story-flow/enums/StageState.enum";
import { StoryStage } from "@/lib/story-flow/enums/StoryStage.enum";
import { Urgency } from "@/lib/story-flow/enums/Urgency.enum";
import { countNeedsByChannel, describeRowDeadline, filterRows, groupRows, parseStoriesQuery, storiesHref, type StoriesQuery } from "./story-board-view";

const CHANNELS = ["chuyen-doi", "lich-su"];

/**
 * Hàng mẫu kèm phần ghi đè độ gấp, kênh, tên.
 * @param patch - trường cần đổi
 * @returns hàng bảng
 */
function row(patch: { id: number; urgency: Urgency; channel?: string; title?: string }): StoryRow {
  const flow = {
    stage: StoryStage.Write, state: StageState.Todo, stateLabel: "Chưa viết", reason: "", action: null, urgency: patch.urgency,
    isOverdue: false, doneStages: [], waitingForWebArt: false, publishAt: null,
  };

  return {
    chapterId: patch.id, chapterNo: patch.id, title: patch.title ?? `Chương ${patch.id}`, seriesId: 1, seriesTitle: "Bộ",
    channel: patch.channel ?? "chuyen-doi", channelLabel: "Kênh", words: 0, videoId: null, durationSec: null, cover: null, flow,
    updatedAt: new Date("2026-12-19T00:00:00Z"),
  };
}

/**
 * Bộ lọc mặc định kèm phần ghi đè.
 * @param patch - trường cần đổi
 * @returns bộ lọc
 */
function query(patch: Partial<StoriesQuery>): StoriesQuery {
  return { channel: null, onlyMine: false, search: "", paused: false, showDone: false, ...patch };
}

describe("parseStoriesQuery", () => {
  it("chỉ nhận kênh đang chạy, kênh lạ thành null", () => {
    expect(parseStoriesQuery({ channel: "lich-su" }, CHANNELS).channel).toBe("lich-su");
    expect(parseStoriesQuery({ channel: "tu-tien" }, CHANNELS).channel).toBeNull();
  });

  it("đọc cờ mine, paused, done và cắt khoảng trắng ô tìm", () => {
    const parsed = parseStoriesQuery({ mine: "1", paused: "1", done: "1", q: "  bạch đằng " }, CHANNELS);

    expect(parsed).toEqual({ channel: null, onlyMine: true, paused: true, showDone: true, search: "bạch đằng" });
  });

  it("kênh bị bỏ qua khi xem kênh đã dừng; giá trị mảng lấy phần tử đầu", () => {
    expect(parseStoriesQuery({ channel: "lich-su", paused: "1" }, CHANNELS).channel).toBeNull();
    expect(parseStoriesQuery({ q: ["a", "b"] }, CHANNELS).search).toBe("a");
  });
});

describe("filterRows", () => {
  const rows = [
    row({ id: 1, urgency: Urgency.Urgent, title: "Bạch Đằng Lần Nữa" }),
    row({ id: 2, urgency: Urgency.Machine, channel: "lich-su" }),
    row({ id: 3, urgency: Urgency.Done, channel: "lich-su" }),
    row({ id: 4, urgency: Urgency.Yours, channel: "lich-su" }),
  ];

  it("lọc theo kênh", () => {
    expect(filterRows(rows, query({ channel: "lich-su" })).map((item) => item.chapterId)).toEqual([2, 3, 4]);
  });

  it("chỉ việc cần tôi giữ urgent và yours", () => {
    expect(filterRows(rows, query({ onlyMine: true })).map((item) => item.chapterId)).toEqual([1, 4]);
  });

  it("tìm tên không phân biệt hoa thường và dấu", () => {
    expect(filterRows(rows, query({ search: "bach dang" })).map((item) => item.chapterId)).toEqual([1]);
  });

  it("không khớp thì rỗng", () => {
    expect(filterRows(rows, query({ search: "zzz" }))).toEqual([]);
  });
});

describe("groupRows", () => {
  it("chia ba nhóm, giữ thứ tự", () => {
    const grouped = groupRows([
      row({ id: 1, urgency: Urgency.Urgent }), row({ id: 2, urgency: Urgency.Yours }),
      row({ id: 3, urgency: Urgency.Machine }), row({ id: 4, urgency: Urgency.Done }),
    ]);

    expect(grouped.mine.map((item) => item.chapterId)).toEqual([1, 2]);
    expect(grouped.machine.map((item) => item.chapterId)).toEqual([3]);
    expect(grouped.done.map((item) => item.chapterId)).toEqual([4]);
  });
});

describe("countNeedsByChannel", () => {
  it("đếm việc cần làm theo kênh", () => {
    const counts = countNeedsByChannel([
      row({ id: 1, urgency: Urgency.Urgent }), row({ id: 2, urgency: Urgency.Yours, channel: "lich-su" }),
      row({ id: 3, urgency: Urgency.Machine }), row({ id: 4, urgency: Urgency.Yours }),
    ]);

    expect(counts.get("chuyen-doi")).toBe(2);
    expect(counts.get("lich-su")).toBe(1);
  });
});

describe("storiesHref", () => {
  it("bỏ tham số rỗng, giữ phần còn lại", () => {
    expect(storiesHref(query({}), {})).toBe("/stories");
    expect(storiesHref(query({ channel: "lich-su", onlyMine: true }), { onlyMine: false })).toBe("/stories?channel=lich-su");
    expect(storiesHref(query({ search: "a b" }), { paused: true })).toBe("/stories?q=a+b&paused=1");
  });
});

describe("describeRowDeadline", () => {
  const NOW = new Date("2026-12-19T05:00:00Z");
  const flowWith = (patch: { publishAt: Date | null; isOverdue?: boolean; urgency?: Urgency }) => ({
    ...row({ id: 1, urgency: patch.urgency ?? Urgency.Yours }).flow, publishAt: patch.publishAt, isOverdue: patch.isOverdue ?? false,
  });

  it("hạn hôm nay chỉ ghi giờ, hạn ngày khác ghi thêm ngày/tháng", () => {
    expect(describeRowDeadline(flowWith({ publishAt: new Date("2026-12-19T12:00:00Z") }), NOW)?.text).toBe("Hẹn 19:00 nay");
    expect(describeRowDeadline(flowWith({ publishAt: new Date("2026-12-21T12:00:00Z") }), NOW)?.text).toBe("Hẹn 19:00 21/12");
  });

  it("quá hẹn thì đỏ, chưa hẹn hoặc đã đăng thì không có hạn", () => {
    expect(describeRowDeadline(flowWith({ publishAt: new Date("2026-12-17T12:00:00Z"), isOverdue: true }), NOW)).toEqual({ text: "Quá hẹn 19:00", isOverdue: true });
    expect(describeRowDeadline(flowWith({ publishAt: null }), NOW)).toBeNull();
    expect(describeRowDeadline(flowWith({ publishAt: new Date("2026-12-17T12:00:00Z"), urgency: Urgency.Done }), NOW)).toBeNull();
  });
});
