import { describe, expect, it } from "vitest";
import type { StoryRow } from "@/lib/story-flow/board";
import { StageState } from "@/lib/story-flow/enums/StageState.enum";
import { StoryStage } from "@/lib/story-flow/enums/StoryStage.enum";
import { Urgency } from "@/lib/story-flow/enums/Urgency.enum";
import { ShelfFilter } from "./enums/ShelfFilter.enum";
import { StoriesView } from "./enums/StoriesView.enum";
import { StoryTab } from "./enums/StoryTab.enum";
import { countNeedsByChannel, describeRowDeadline, filterRows, kpiChannels, matchesSearch, parseStoriesQuery, storiesHref, type StoriesQuery } from "./story-board-view";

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
    channel: patch.channel ?? "chuyen-doi", channelLabel: "Kênh", words: 0, videoId: null, durationSec: null, youtubeVideoId: null, cover: null, flow,
    updatedAt: new Date("2026-12-19T00:00:00Z"),
  };
}

/**
 * Bộ lọc mặc định kèm phần ghi đè.
 * @param patch - trường cần đổi
 * @returns bộ lọc
 */
function query(patch: Partial<StoriesQuery>): StoriesQuery {
  return { channel: null, tab: StoryTab.Mine, view: StoriesView.Shelf, shelf: ShelfFilter.All, search: "", paused: false, ...patch };
}

describe("parseStoriesQuery", () => {
  it("chỉ nhận kênh đang chạy, kênh lạ thành null", () => {
    expect(parseStoriesQuery({ channel: "lich-su" }, CHANNELS).channel).toBe("lich-su");
    expect(parseStoriesQuery({ channel: "tu-tien" }, CHANNELS).channel).toBeNull();
  });

  it("AC-3 đọc tab, view, paused và cắt khoảng trắng ô tìm; giá trị lạ về mặc định", () => {
    const parsed = parseStoriesQuery({ tab: "done", view: "table", shelf: "paused", paused: "1", q: "  bạch đằng " }, CHANNELS);

    expect(parsed).toEqual({ channel: null, tab: StoryTab.Done, view: StoriesView.Table, shelf: ShelfFilter.Paused, paused: true, search: "bạch đằng" });
    expect(parseStoriesQuery({ tab: "x", view: "y" }, CHANNELS)).toMatchObject({ tab: StoryTab.Mine, view: StoriesView.Shelf });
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
    expect(filterRows(rows, query({ channel: "lich-su", tab: StoryTab.All })).map((item) => item.chapterId)).toEqual([2, 3, 4]);
  });

  it("AC-3 tab Cần bạn giữ urgent và yours; Máy và Đã đăng loại trừ nhau; Tất cả đủ ba", () => {
    expect(filterRows(rows, query({ tab: StoryTab.Mine })).map((item) => item.chapterId)).toEqual([1, 4]);
    expect(filterRows(rows, query({ tab: StoryTab.Machine })).map((item) => item.chapterId)).toEqual([2]);
    expect(filterRows(rows, query({ tab: StoryTab.Done })).map((item) => item.chapterId)).toEqual([3]);
    expect(filterRows(rows, query({ tab: StoryTab.All })).map((item) => item.chapterId)).toEqual([1, 2, 3, 4]);
  });

  it("tìm tên không phân biệt hoa thường và dấu", () => {
    expect(filterRows(rows, query({ search: "bach dang" })).map((item) => item.chapterId)).toEqual([1]);
  });

  it("không khớp thì rỗng", () => {
    expect(filterRows(rows, query({ search: "zzz" }))).toEqual([]);
  });
});

describe("AC-15 tìm không phân biệt dấu và hoa thường", () => {
  it("khớp tên có dấu bằng chữ không dấu; rỗng thì khớp hết", () => {
    expect(matchesSearch("Chuyện Đời Lắng Đọng", "chuyen doi")).toBe(true);
    expect(matchesSearch("Sử Ký Kể Chuyện", "chuyen doi")).toBe(false);
    expect(matchesSearch("Bất kỳ", "")).toBe(true);
  });
});

describe("AC-16 KPI theo kênh đang xem", () => {
  it("chọn một kênh thì chỉ kênh đó, không chọn thì các kênh đang chạy; xem kênh dừng thì không có kênh nào", () => {
    expect(kpiChannels(query({ channel: "lich-su" }), CHANNELS)).toEqual(["lich-su"]);
    expect(kpiChannels(query({}), CHANNELS)).toEqual(CHANNELS);
    expect(kpiChannels(query({ paused: true }), CHANNELS)).toEqual([]);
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
    expect(storiesHref(query({ channel: "lich-su", tab: StoryTab.Done }), { tab: StoryTab.Mine })).toBe("/stories?channel=lich-su");
    expect(storiesHref(query({ search: "a b" }), { paused: true })).toBe("/stories?q=a+b&paused=1");
    expect(storiesHref(query({ view: StoriesView.Table }), { tab: StoryTab.All })).toBe("/stories?tab=all&view=table");
    expect(storiesHref(query({}), { shelf: ShelfFilter.Mine })).toBe("/stories?shelf=mine");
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
