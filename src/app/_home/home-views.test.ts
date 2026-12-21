import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { StageState } from "@/lib/story-flow/enums/StageState.enum";
import { StoryStage } from "@/lib/story-flow/enums/StoryStage.enum";
import { Urgency } from "@/lib/story-flow/enums/Urgency.enum";
import { DeltaDirection } from "@/lib/home/enums/DeltaDirection.enum";
import { KpiKey } from "@/lib/home/enums/KpiKey.enum";
import { KpiTone } from "@/lib/home/enums/KpiTone.enum";
import { TaskTab } from "@/lib/home/enums/TaskTab.enum";
import type { KpiCard } from "@/lib/home/kpi-model";
import { buildTaskRow } from "@/lib/home/task-row-model";
import { defaultTaskTab, taskTabs } from "@/lib/home/task-tabs";
import { HOUR_MS, NOW, rowOf } from "@/lib/home/__tests__/fixtures";
import { HomeHeaderView } from "./home-header";
import { KpiEmptyView, KpiErrorView, KpiRowView } from "./kpi-view";
import { TaskBoard, TaskErrorView } from "./task-board";
import type { HomeTasks } from "./load-tasks";

vi.mock("@/app/actions", () => ({ setViewChannelAction: vi.fn() }));

const NO_SCORES = { doctor: null, outline: null, qc: null };
const DAY = 24 * HOUR_MS;

const ownerRows = [
  rowOf({ stage: StoryStage.Render, state: StageState.Waiting, stateLabel: "Cần sửa", urgency: Urgency.Urgent, action: { label: "Sửa chương và dựng lại", href: "/chapters/1#edit-held" } }, { chapterId: 1, chapterNo: 38, title: "Xếp vali ra cổng" }),
  rowOf({ stage: StoryStage.ReviewVideo, urgency: Urgency.Yours }, { chapterId: 2, chapterNo: 36, title: "Sổ đỏ", updatedAt: new Date(NOW.getTime() - 30 * 60_000) }),
  rowOf({ stage: StoryStage.ReviewVideo, urgency: Urgency.Yours }, { chapterId: 3, chapterNo: 35, title: "Bán nhà trả nợ", updatedAt: new Date(NOW.getTime() - 5 * DAY) }),
  rowOf({ stage: StoryStage.Render, state: StageState.Running, stateLabel: "Đang dựng", urgency: Urgency.Machine, action: null }, { chapterId: 4, chapterNo: 39, title: "Gian bếp" }),
];

/**
 * Dữ liệu khối việc dựng từ các dòng mẫu.
 * @param rows - dòng việc
 * @param channelFilter - kênh đang lọc
 * @returns dữ liệu khối việc
 */
function tasksOf(rows = ownerRows, channelFilter: string | null = null): HomeTasks {
  const tabs = taskTabs(rows);
  const rowsByTab = Object.fromEntries(tabs.map((tab) => [tab.tab, rows.filter((row) => taskTabs([row]).find((entry) => entry.tab === tab.tab)?.count === 1).map((row) => buildTaskRow(row, NO_SCORES, NOW))]));
  const totalByTab = Object.fromEntries(tabs.map((tab) => [tab.tab, tab.count]));

  const channelFilterName = channelFilter ? "Chuyện Đời Lắng Đọng" : null;

  return { tabs, defaultTab: defaultTaskTab(rows), rowsByTab, totalByTab, channelFilter, channelFilterName } as unknown as HomeTasks;
}

const kpiCard = (key: KpiKey, patch: Partial<KpiCard> = {}): KpiCard => ({ key, label: "Nhãn", valueText: "3.696", tone: KpiTone.Neutral, delta: null, compareText: null, ...patch });

describe("HomeHeaderView", () => {
  it("AC-1/AC-2: lời chào không tên, ngày, tóm tắt và nút chính có nhãn + đích", () => {
    const html = renderToStaticMarkup(createElement(HomeHeaderView, { header: { greeting: "Chào buổi tối", dateText: "Thứ Hai, 21/12", summary: "2 việc cần bạn, trong đó 1 việc gấp.", primary: { label: "Sửa · Ch.38", href: "/chapters/1" } } }));

    expect(html).toContain("<h1");
    expect(html).toContain("Chào buổi tối");
    expect(html).toContain("Thứ Hai, 21/12 · 2 việc cần bạn, trong đó 1 việc gấp.");
    expect(html).toMatch(/<a [^>]*href="\/chapters\/1"[^>]*>[\s\S]*Sửa · Ch\.38/);
    expect(html).not.toContain("Chào buổi tối,");
  });
});

describe("KpiRowView", () => {
  const cards = [
    kpiCard(KpiKey.Views, { label: "Lượt xem 28 ngày", delta: { direction: DeltaDirection.Up, text: "▲ 10%" }, compareText: "so với 7 ngày trước" }),
    kpiCard(KpiKey.Ctr, { label: "CTR", valueText: "4,2%", tone: KpiTone.Good }),
    kpiCard(KpiKey.Retention, { label: "Giữ chân phút 2", valueText: "33%", tone: KpiTone.Low }),
    kpiCard(KpiKey.Published, { label: "Video đã đăng", valueText: "24" }),
  ];

  it("AC-3: bốn thẻ riêng, nhãn, số và vùng có aria-label", () => {
    const html = renderToStaticMarkup(createElement(KpiRowView, { cards, scopeLabel: "Cả hai kênh" }));

    expect(html.match(/class="ui-kpi"/g)).toHaveLength(4);
    expect(html).toContain('aria-label="Số liệu 28 ngày, Cả hai kênh"');
    expect(html).toContain("Lượt xem 28 ngày");
    expect(html).toContain(">24<");
  });

  it("AC-4: màu theo ngưỡng qua data-tone, số trung tính không tô", () => {
    const html = renderToStaticMarkup(createElement(KpiRowView, { cards, scopeLabel: "x" }));

    expect(html).toContain('data-tone="good"');
    expect(html).toContain('data-tone="low"');
    expect(html.match(/data-tone="neutral"/g)).toHaveLength(2);
  });

  it("AC-5: delta có mũi tên và chữ so sánh; thẻ thiếu delta thì không có hàng delta", () => {
    const html = renderToStaticMarkup(createElement(KpiRowView, { cards, scopeLabel: "x" }));

    expect(html).toContain("▲ 10%");
    expect(html).toContain("so với 7 ngày trước");
    expect(html.match(/class="ui-drow"/g)).toHaveLength(1);
  });

  it("AC-18: rỗng hiện — ở cả bốn thẻ; lỗi có role=alert và nút Tải lại", () => {
    const empty = renderToStaticMarkup(createElement(KpiEmptyView));
    const failed = renderToStaticMarkup(createElement(KpiErrorView));

    expect(empty.match(/>—</g)).toHaveLength(4);
    expect(failed).toContain('role="alert"');
    expect(failed).toContain("Tải lại");
  });
});

describe("TaskBoard", () => {
  it("AC-6: bốn tab có số đếm, tab đầu có việc gấp được chọn sẵn, chấm đỏ ở tab chứa việc gấp, gợi ý trách nhiệm", () => {
    const html = renderToStaticMarkup(createElement(TaskBoard, { data: tasksOf() }));

    expect(html).toContain("Gỡ kẹt");
    expect(html).toContain("Duyệt truyện");
    expect(html).toContain("Duyệt video");
    expect(html).toContain("Máy đang làm");
    expect(html).toMatch(/aria-pressed="true"[^>]*>[\s\S]*?Gỡ kẹt/);
    expect(html.match(/class="ui-udot"/g)).toHaveLength(1);
    expect(html).toContain("Video bị giữ hoặc máy đang chờ bạn mở khoá");
  });

  it("AC-7: mỗi dòng cần người đúng MỘT nút, dòng máy làm không có nút; tiêu đề 'Ch.N: tên'", () => {
    const html = renderToStaticMarkup(createElement(TaskBoard, { data: { ...tasksOf(), defaultTab: TaskTab.ReviewVideo } }));
    const rows = html.split('<li class="ui-task"').slice(1);

    expect(rows.length).toBeGreaterThanOrEqual(2);
    expect(rows.every((row) => (row.match(/class="ui-act"/g) ?? []).length === 1)).toBe(true);
    expect(html).toContain("Ch.36: Sổ đỏ");
  });

  it("AC-7: việc gấp có data-urgent, việc cũ ≥4 ngày có data-old, việc mới <24h có chấm mới", () => {
    const fix = renderToStaticMarkup(createElement(TaskBoard, { data: tasksOf() }));
    const review = renderToStaticMarkup(createElement(TaskBoard, { data: { ...tasksOf(), defaultTab: TaskTab.ReviewVideo } }));

    expect(fix).toContain('data-urgent="true"');
    expect(review).toContain('data-old="true"');
    expect(review).toContain('class="ui-unread"');
    expect(review).toContain("Ch.35: Bán nhà trả nợ");
  });

  it("AC-6: footer 'Đang hiện X trên Y việc' và link tới /stories", () => {
    const html = renderToStaticMarkup(createElement(TaskBoard, { data: tasksOf() }));

    expect(html).toMatch(/Đang hiện 1 trên 1 việc/);
    expect(html).toContain('href="/stories"');
  });

  it("AC-6: tối đa 5 dòng, Y là tổng thật khi nhiều hơn 5", () => {
    const many = Array.from({ length: 8 }, (_, index) => rowOf({ stage: StoryStage.ReviewVideo, urgency: Urgency.Yours }, { chapterId: 100 + index, chapterNo: 100 + index }));
    const data = tasksOf(many);
    const limited = { ...data, rowsByTab: { ...data.rowsByTab, [TaskTab.ReviewVideo]: data.rowsByTab[TaskTab.ReviewVideo].slice(0, 5) } };

    const html = renderToStaticMarkup(createElement(TaskBoard, { data: limited }));

    expect(html.split('<li class="ui-task"').length - 1).toBe(5);
    expect(html).toMatch(/Đang hiện 5 trên 8 việc/);
  });

  it("AC-9: đang lọc một kênh thì có chip lọc có nút bỏ lọc ×", () => {
    const html = renderToStaticMarkup(createElement(TaskBoard, { data: tasksOf(ownerRows, "chuyen-doi") }));

    expect(html).toContain('aria-label="Bỏ lọc kênh"');
    expect(html).toContain("Chuyện Đời");
  });

  it("AC-18: hết việc ở tab hiện 'Hết việc' kèm 'Viết truyện mới' → /series/new; lỗi có role=alert", () => {
    const empty = renderToStaticMarkup(createElement(TaskBoard, { data: tasksOf([]) }));
    const failed = renderToStaticMarkup(createElement(TaskErrorView));

    expect(empty).toContain("Hết việc");
    expect(empty).toContain('href="/series/new"');
    expect(failed).toContain('role="alert"');
    expect(failed).toContain("Chưa tải được danh sách việc");
  });
});
