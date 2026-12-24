import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { minutesAgo, monitorFacts, monitorVideo, NOW } from "@/lib/studio/monitor/__tests__/monitor-fixtures";
import { buildMonitorBoard } from "@/lib/studio/monitor/build-monitor-board";
import type { MonitorFacts } from "@/lib/studio/monitor/monitor.types";
import { BoardView } from "./board-view";

vi.mock("@/app/actions", () => ({ rerenderAction: vi.fn(), retryPublishAction: vi.fn() }));
vi.mock("@/app/studio/pause-actions", () => ({ setStudioAiPauseAction: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const markup = (patch: Partial<MonitorFacts>) => {
  const board = buildMonitorBoard({ facts: monitorFacts(patch), now: NOW });

  return renderToStaticMarkup(createElement(BoardView, { board, now: NOW, sources: null }));
};

describe("trang Tình trạng", () => {
  it("AC-1 rảnh thì nói không cần làm gì, không có gì hỏng", () => {
    expect(markup({})).toContain("Máy đang rảnh. Bạn không cần làm gì.");
    expect(markup({})).toContain("Không có gì hỏng");
  });

  it("AC-3 cần mở Chrome thì có nút kiểm lại và đổi AI vẽ", () => {
    const html = markup({ writeQueue: 2, browserSeenAt: minutesAgo(30) });

    expect(html).toContain("Tôi đã mở, kiểm lại");
    expect(html).toContain("Đổi AI vẽ");
  });

  it("AC-6 mỗi mục hỏng có đúng một nút sửa, chi tiết gốc nằm trong phần gập", () => {
    const html = markup({ videos: [monitorVideo({ status: "failed", error: "ffmpeg lỗi: Command failed" })] });

    expect(html.match(/mon-primary/gu)).toHaveLength(1);
    expect(html).toMatch(/<details>.*ffmpeg lỗi: Command failed.*<\/details>/u);
  });

  it("AC-11 không lộ tên vai AI, mã model hay phần trăm lẻ", () => {
    const html = markup({ videos: [monitorVideo()] });

    expect(html).not.toMatch(/Director|Image Artist|lượt 1|\d[.,]\d+%/u);
  });

  it("AC-13 tạm dừng AI thì có nút cho chạy lại", () => {
    expect(markup({ isPaused: true })).toContain("Cho AI chạy lại");
  });

  it("việc xong hôm trước có kèm ngày", () => {
    const images = { state: "done", finishedAt: minutesAgo(1500).toISOString(), log: [] };

    expect(markup({ videos: [monitorVideo({ progress: { steps: { images } } })] })).toContain("22:00 22/12");
  });
});
