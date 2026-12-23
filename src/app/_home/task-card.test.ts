import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { StageState } from "@/lib/story-flow/enums/StageState.enum";
import { StoryStage } from "@/lib/story-flow/enums/StoryStage.enum";
import { Urgency } from "@/lib/story-flow/enums/Urgency.enum";
import { TaskTab } from "@/lib/home/enums/TaskTab.enum";
import { buildTaskRow } from "@/lib/home/task-row-model";
import { taskTabs } from "@/lib/home/task-tabs";
import { LIFE_DOCTOR_BLOCK_SCORE, LIFE_DOCTOR_PASS_SCORE } from "@/lib/story/life-doctor";
import { NOW, rowOf } from "@/lib/home/__tests__/fixtures";
import { StepBar } from "./step-bar";
import { TaskBoard } from "./task-board";
import type { HomeTasks } from "./load-tasks";

vi.mock("@/app/actions", () => ({ setViewChannelAction: vi.fn() }));

const HOME_CSS = readFileSync(new URL("./home.css", import.meta.url), "utf8");
const TOKEN_CSS = readFileSync(new URL("../ui-tokens.css", import.meta.url), "utf8");

/** Nền thẻ tối nhất và sáng nhất mà chữ phải đạt tương phản trên đó. */
const CARD_BACKGROUNDS = ["#140d10", "#1e1419"];

/** Tương phản tối thiểu WCAG AA cho chữ thường. */
const WCAG_AA = 4.5;

/**
 * Board một tab chứa các dòng việc đã tính điểm.
 * @param doctor - điểm Doctor của dòng
 * @param row - patch dòng
 * @returns dữ liệu khối việc
 */
function boardOf(doctor: number | null, flow = {}): HomeTasks {
  const source = rowOf({ stage: StoryStage.Render, state: StageState.Blocked, urgency: Urgency.Urgent, ...flow }, { chapterId: 1, chapterNo: 38, title: "Xếp vali" });
  const rows = [buildTaskRow(source, { doctor, outline: null, qc: null }, NOW)];
  const tabs = taskTabs([source]);

  return { tabs, defaultTab: TaskTab.Fix, rowsByTab: { [TaskTab.Fix]: rows }, totalByTab: { [TaskTab.Fix]: 1 }, channelFilter: null, channelFilterName: null } as unknown as HomeTasks;
}

/**
 * Độ sáng tương đối WCAG của màu hex #rrggbb.
 * @param hex - màu
 * @returns độ sáng 0..1
 */
function luminance(hex: string): number {
  const [red, green, blue] = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255).map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));

  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/**
 * Tỉ lệ tương phản WCAG giữa hai màu hex.
 * @param first - màu một
 * @param second - màu hai
 * @returns tỉ lệ ≥1
 */
function contrast(first: string, second: string): number {
  const [light, dark] = [luminance(first), luminance(second)].sort((left, right) => right - left);

  return (light + 0.05) / (dark + 0.05);
}

describe("thẻ việc: thanh 8 đoạn (AC-2)", () => {
  it("AC-2: hiện 8 đoạn liền và dòng 'Bước 7/8 · Dựng' kèm nhãn trạng thái", () => {
    const html = renderToStaticMarkup(createElement(TaskBoard, { data: boardOf(90) }));

    expect(html).toMatch(/class="ui-segs"[^>]*>(?:<i data-state="[a-z]+"><\/i>){8}<\/div>/);
    expect(html).toContain("Bước 7/8 · Dựng");
    expect(html).toContain('class="ui-stt"');
  });

  it("AC-2: tên 8 bước gập sau nút 'Xem 8 bước' có aria-expanded=false, mở ra có aria-expanded=true và đủ 8 tên", () => {
    const closed = renderToStaticMarkup(createElement(TaskBoard, { data: boardOf(90) }));
    const steps = boardOf(90).rowsByTab[TaskTab.Fix][0].steps;
    const opened = renderToStaticMarkup(createElement(StepBar, { steps, progress: { position: 7, total: 8, name: "Dựng" }, statusLabel: "Bị dừng", isInitiallyOpen: true }));

    expect(closed).toMatch(/<button[^>]*aria-expanded="false"[^>]*>Xem 8 bước/);
    expect(closed).not.toContain("ui-steplist");
    expect(opened).toMatch(/aria-expanded="true"/);
    expect((opened.match(/<li /g) ?? []).length).toBe(8);
    expect(opened).toContain("Dàn ý");
    expect(opened).toContain("Đăng");
  });
});

describe("thẻ việc: một nút, chữ Đạt/Cần xem, hạn (AC-3)", () => {
  it("AC-3: đúng một nút chính và điểm Doctor kèm chữ 'Đạt' khi đạt", () => {
    const html = renderToStaticMarkup(createElement(TaskBoard, { data: boardOf(LIFE_DOCTOR_PASS_SCORE) }));

    expect((html.match(/class="ui-act"/g) ?? []).length).toBe(1);
    expect(html).toContain("Đạt");
  });

  it("AC-3: điểm lưng chừng ghi chữ 'Cần xem', không chỉ dựa vào màu", () => {
    const html = renderToStaticMarkup(createElement(TaskBoard, { data: boardOf(LIFE_DOCTOR_BLOCK_SCORE) }));

    expect(html).toContain("Cần xem");
  });

  it("AC-3: quá hẹn nhiều ngày ghi 'Quá hẹn N ngày' ở cột Thời hạn", () => {
    const publishAt = new Date(NOW.getTime() - 5 * 24 * 3_600_000);
    const html = renderToStaticMarkup(createElement(TaskBoard, { data: boardOf(90, { isOverdue: true, publishAt }) }));

    expect(html).toContain("Thời hạn");
    expect(html).toContain("Quá hẹn 5 ngày");
  });
});

describe("thẻ việc: màu trạng thái (AC-1)", () => {
  it("AC-1: các luật trạng thái của thẻ việc chỉ dùng accent và bad, không dùng ok/warn/run", () => {
    const rules = HOME_CSS.split("\n").filter((line) => /\.ui-(stt|score|segs|steplist|tbadge)/.test(line));

    expect(rules.length).toBeGreaterThan(0);
    expect(rules.filter((line) => /--ui-(ok|warn|run)\b/.test(line))).toEqual([]);
  });

  it("AC-1: chữ phụ và chữ trạng thái đạt tương phản WCAG AA trên nền thẻ", () => {
    const names = ["muted", "dim", "accent", "bad", "fg"];
    const pairs = names.flatMap((name) => CARD_BACKGROUNDS.map((background) => ({ name, background, ratio: contrast(TOKEN_CSS.match(new RegExp(`--ui-${name}:\\s*(#[0-9a-f]{6})`, "i"))?.[1] ?? "#000000", background) })));

    expect(pairs.filter((pair) => pair.ratio < WCAG_AA)).toEqual([]);
  });
});
