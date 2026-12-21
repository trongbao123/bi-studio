import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SegmentState } from "@/lib/storyboard/enums/SegmentState.enum";
import { WorkbenchStage, type WorkbenchStageProps } from "./stage";

/** Markup của trình phát với dữ liệu cho trước. */
function render(overrides: Partial<WorkbenchStageProps> = {}): string {
  const props: WorkbenchStageProps = {
    player: { src: "/api/videos/12/long.mp4?v=81", poster: undefined, markers: [{ at: 50, percent: 25, time: "0:50", note: "Ảnh lệch" }] },
    emptyText: "Chưa có bản dựng để xem.", mediaRef: { current: null }, mediaEvents: {}, time: 30, duration: 200, isPlaying: false, message: "",
    segment: { index: 8, start: 20, end: 40, label: "Tiệm sửa xe", posterUrl: null, frame: undefined, state: SegmentState.Done, needsTts: false, hasTimecode: true },
    onSeek: vi.fn(), onStep: vi.fn(), onTogglePlay: vi.fn(), onPlaySegment: vi.fn(), ...overrides,
  };

  return renderToStaticMarkup(createElement(WorkbenchStage, props));
}

describe("WorkbenchStage", () => {
  it("AC-19 có nhãn đoạn, đồng hồ, nút Phát đoạn này mở", () => {
    const markup = render();

    expect(markup).toContain("Đoạn 9 · Tiệm sửa xe");
    expect(markup).toContain("0:30");
    expect(markup).toContain("3:20");
    expect(markup).toMatch(/Phát đoạn này/u);
    expect(markup).not.toMatch(/<button[^>]*disabled[^>]*>[^<]*Phát đoạn này/u);
  });

  it("RV-4 thẻ video có data-qc-player để QcHoldNotice nhảy mốc; RV-6 có âm lượng, tắt tiếng, toàn màn hình", () => {
    const markup = render();

    expect(markup).toContain("data-qc-player");
    expect(markup).toContain('aria-label="Tắt tiếng"');
    expect(markup).toContain('aria-label="Âm lượng"');
    expect(markup).toContain('aria-label="Toàn màn hình"');
  });

  it("AC-35 vạch đỏ QC bấm nhảy mốc, có nhãn đọc được", () => {
    const markup = render();

    expect(markup).toContain('aria-label="Nhảy tới 0:50: Ảnh lệch"');
  });

  it("AC-37 chưa có video -> thông báo và lý do, không thẻ video", () => {
    const markup = render({ player: null });

    expect(markup).toContain("Chưa có video để xem");
    expect(markup).toContain("Chưa có bản dựng để xem.");
    expect(markup).not.toContain("<video");
  });

  it("edge 13 lỗi phát hiện ngay dưới điều khiển", () => {
    expect(render({ message: "Chưa phát được nguồn media." })).toContain("Chưa phát được nguồn media.");
  });

  it("Phát đoạn này khoá kèm lý do khi đoạn chưa có mốc giờ", () => {
    const markup = render({ segment: { index: 0, start: 0, end: 0, label: "", posterUrl: null, frame: undefined, state: SegmentState.Wait, needsTts: false, hasTimecode: false } });

    expect(markup).toContain("Phát được khi video đã dựng xong và đoạn có mốc giờ.");
  });
});
