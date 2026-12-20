import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { StoryRow } from "@/lib/story-flow/board";
import { StageState } from "@/lib/story-flow/enums/StageState.enum";
import { StoryStage } from "@/lib/story-flow/enums/StoryStage.enum";
import { Urgency } from "@/lib/story-flow/enums/Urgency.enum";
import type { StoryFlow } from "@/lib/story-flow/flow";
import { groupTodayRows } from "@/lib/story-flow/today";
import { ChannelHealthView, TodayEmptyView, TodayErrorView, TodayGroupsView } from "./home-sections";

const NOW = new Date("2026-12-19T13:00:00Z");

/**
 * Hàng bảng mẫu với vòng đời tuỳ chỉnh.
 * @param flow - phần vòng đời khác mặc định
 * @param title - tên chương
 * @returns hàng bảng
 */
function rowOf(flow: Partial<StoryFlow>, title: string): StoryRow {
  const baseFlow: StoryFlow = {
    stage: StoryStage.ReviewVideo, state: StageState.Waiting, stateLabel: "Chờ duyệt", reason: "Video đã dựng xong, chờ bạn xem và duyệt.",
    action: { label: "Xem và duyệt", href: "/videos/7" }, urgency: Urgency.Yours, isOverdue: false, doneStages: [], waitingForWebArt: false, publishAt: null,
  };

  return {
    chapterId: 1, chapterNo: 37, title, seriesId: 1, seriesTitle: "s", channel: "chuyen-doi", channelLabel: "Chuyện Đời Lắng Đọng", words: 0, videoId: 7,
    durationSec: null, cover: null, flow: { ...baseFlow, ...flow }, updatedAt: NOW,
  };
}

const OVERDUE = rowOf({ urgency: Urgency.Urgent, isOverdue: true, publishAt: new Date("2026-12-19T12:00:00Z") }, "Chương quá hẹn");
const LOGIN = rowOf({
  urgency: Urgency.Urgent, stage: StoryStage.Render, state: StageState.Blocked, stateLabel: "Bị dừng",
  reason: "Máy dựng bị đăng xuất khỏi Codex. Đăng nhập lại là máy dựng tiếp.", action: { label: "Đăng nhập lại Codex", href: "/settings/ai" },
}, "Chương bị dừng");
const MINE = rowOf({ urgency: Urgency.Yours }, "Chương đến lượt");
const AUTO = rowOf({ urgency: Urgency.Machine, stage: StoryStage.Render, state: StageState.Running, stateLabel: "Đang dựng", reason: "Máy đang dựng video (ảnh, giọng, ghép).", action: null }, "Chương máy làm");

function groupsMarkup(): string {
  const groups = groupTodayRows([OVERDUE, LOGIN, MINE, AUTO]);

  return renderToStaticMarkup(createElement(TodayGroupsView, { groups, now: NOW }));
}

describe("TodayGroupsView", () => {
  it("AC: ba nhóm Gấp / Đến lượt bạn / Máy đang tự làm", () => {
    const markup = groupsMarkup();

    expect(markup).toContain("Gấp");
    expect(markup).toContain("Đến lượt bạn");
    expect(markup).toContain("Máy đang tự làm");
  });

  it("AC: mỗi dòng cần người có đúng 1 nút chính, dòng máy làm không có nút", () => {
    const markup = groupsMarkup();
    const rows = markup.split("<li ").slice(1);

    expect(rows).toHaveLength(4);
    expect(rows.map((row) => (row.match(/<a /g) ?? []).length)).toEqual([1, 1, 1, 0]);
    expect(markup).toContain("Máy đang làm");
  });

  it("AC: lỗi Codex ở nhóm Gấp, nói bằng lời thường, nút 'Đăng nhập lại Codex'", () => {
    const markup = groupsMarkup();

    expect(markup).toContain("Máy dựng bị đăng xuất khỏi Codex");
    expect(markup).toContain("Đăng nhập lại Codex");
    expect(markup).toContain('href="/settings/ai"');
    expect(markup.indexOf("Chương bị dừng")).toBeLessThan(markup.indexOf("Đến lượt bạn"));
  });

  it("AC: quá giờ hẹn thì hạn chữ đỏ 'Quá hẹn 19:00'", () => {
    const markup = groupsMarkup();

    expect(markup).toMatch(/text-danger[^>]*>Quá hẹn 19:00</);
  });

  it("AC: không có chữ kỹ thuật", () => {
    const markup = groupsMarkup();

    for (const word of ["Error", "held", "QC:"]) {
      expect(markup).not.toContain(word);
    }
  });

  it("nhóm rỗng thì không vẽ tiêu đề nhóm", () => {
    const groups = groupTodayRows([MINE]);
    const markup = renderToStaticMarkup(createElement(TodayGroupsView, { groups, now: NOW }));

    expect(markup).not.toContain("Máy đang tự làm");
    expect(markup).not.toContain("Gấp");
  });
});

describe("trạng thái trống và lỗi", () => {
  it("AC: hết việc thì 'Hết việc rồi' kèm lối xem tiến độ", () => {
    const markup = renderToStaticMarkup(createElement(TodayEmptyView));

    expect(markup).toContain("Hết việc rồi");
    expect(markup).toContain('href="/stories"');
  });

  it("AC: lỗi tải thì có nút Tải lại", () => {
    const markup = renderToStaticMarkup(createElement(TodayErrorView));

    expect(markup).toContain("Tải lại");
    expect(markup).toContain('href="/"');
  });
});

describe("ChannelHealthView", () => {
  const channels = [
    { channel: "chuyen-doi", name: "Chuyện Đời Lắng Đọng", hours: 550, goalHours: 4000, subs: 19, goalSubs: 1000 },
    { channel: "lich-su", name: "Sử Ký Kể Chuyện", hours: null, goalHours: 4000, subs: null, goalSubs: 1000 },
  ];

  it("AC: mỗi kênh một câu nhận xét và số giờ xem / đăng ký so với mốc", () => {
    const markup = renderToStaticMarkup(createElement(ChannelHealthView, { channels }));

    expect(markup).toContain("Hai kênh của bạn");
    expect(markup).toContain("Chuyện Đời Lắng Đọng");
    expect(markup).toContain("Còn thiếu 3.450 giờ xem và 981 người đăng ký tới mốc kiếm tiền.");
    expect(markup).toContain("550 / 4.000");
    expect(markup).toContain("19 / 1.000");
  });

  it("AC: thiếu số thì 'Chưa có số liệu', không NaN", () => {
    const markup = renderToStaticMarkup(createElement(ChannelHealthView, { channels }));

    expect(markup).toContain("Chưa có số liệu giờ xem và người đăng ký.");
    expect(markup).not.toContain("NaN");
  });
});
