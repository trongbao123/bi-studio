import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SegmentState } from "@/lib/storyboard/enums/SegmentState.enum";
import { TimelineLanes, type TimelineLanesProps } from "./timeline-lanes";
import type { WorkbenchCue, WorkbenchSegment, WorkbenchTracks } from "./workbench-tracks";

/** Đoạn mẫu dài 10 giây. */
function segment(index: number, overrides: Partial<WorkbenchSegment> = {}): WorkbenchSegment {
  return {
    index, start: index * 10, end: (index + 1) * 10, label: `Đoạn ${index}`, posterUrl: null, frame: undefined, state: SegmentState.Done,
    needsTts: false, hasTimecode: true, ...overrides,
  };
}

/** Câu mẫu dài 5 giây. */
function cue(index: number, needsTts = false): WorkbenchCue {
  return { index, segmentIndex: Math.floor(index / 2), start: index * 5, end: (index + 1) * 5, text: `Câu ${index}`, needsTts };
}

/** Bốn làn của `segmentCount` đoạn, mỗi đoạn hai câu. */
function tracks(segmentCount: number, overrides: Partial<WorkbenchTracks> = {}): WorkbenchTracks {
  const segments = Array.from({ length: segmentCount }, (_, index) => segment(index));
  const cues = Array.from({ length: segmentCount * 2 }, (_, index) => cue(index));

  return { duration: segmentCount * 10, segments, cues, music: [], effects: [], isFramesMissing: false, spriteUrl: null, ...overrides };
}

/** Markup của timeline với dữ liệu cho trước. */
function render(data: WorkbenchTracks, overrides: Partial<TimelineLanesProps> = {}): string {
  const props: TimelineLanesProps = {
    tracks: data, selectedSegment: 0, selectedCue: undefined, notedSegments: [], scale: 6, automaticScale: 6, time: 0, isPlaying: false, hasAudio: true, waveformUrl: null,
    needleRef: { current: null }, onScale: vi.fn(), onSeek: vi.fn(), onSelect: vi.fn(), onStep: vi.fn(), onTogglePlay: vi.fn(), ...overrides,
  };

  return renderToStaticMarkup(createElement(TimelineLanes, props));
}

/** Đếm số lần chuỗi xuất hiện. */
function count(markup: string, needle: string): number {
  return markup.split(needle).length - 1;
}

describe("TimelineLanes", () => {
  it("AC-43 trên 1.000 câu chỉ vẽ các khối trong cửa sổ nhìn", () => {
    const markup = render(tracks(600));

    expect(count(markup, "data-cue=")).toBeLessThan(80);
    expect(count(markup, "data-seg=")).toBeLessThan(40);
  });

  it("AC-9 đủ bốn làn Cảnh, Giọng, Kịch bản, Nhạc và đầu làn có nhãn", () => {
    const markup = render(tracks(3));

    for (const label of ["Cảnh", "Giọng", "Kịch bản", "Nhạc"]) expect(markup).toContain(`>${label}<`);
  });

  it("AC-11 câu cần đọc lại có chữ cam và nút chip đếm", () => {
    const data = tracks(3);
    data.cues[2] = cue(2, true);
    const markup = render(data, { scale: 24 });

    expect(markup).toContain("Cần đọc lại");
    expect(markup).toContain("1 câu cần đọc lại");
  });

  it("AC-36 thiếu khung hình -> chữ Chưa có khung hình; 0 đoạn -> câu rỗng", () => {
    expect(render(tracks(2, { isFramesMissing: true }))).toContain("Chưa có khung hình");
    expect(render(tracks(0))).toContain("Chưa có đoạn nào");
  });

  it("AC-12 nhạc: tên bản, hoặc báo chưa có thông tin âm thanh", () => {
    expect(render(tracks(2, { music: ["Quiet Fields"] }))).toContain("Quiet Fields");
    expect(render(tracks(2))).toContain("Chưa có thông tin âm thanh");
  });

  it("AC-38 thời lượng quá 900 s -> nói rõ không đo dạng sóng; trong giới hạn có nút Đo dạng sóng", () => {
    expect(render(tracks(100), { waveformUrl: "/long.mp4" })).toContain("Bản dựng quá dài để đo dạng sóng trên trình duyệt.");
    expect(render(tracks(5), { waveformUrl: "/long.mp4" })).toContain("Đo dạng sóng");
  });

  it("AC-15 khối đang chọn được đánh dấu và kim phát nằm trong timeline", () => {
    const markup = render(tracks(3), { selectedSegment: 1 });

    expect(markup).toMatch(/data-seg="1"[^>]*aria-pressed="true"/u);
    expect(markup).toContain("wb-ph");
  });

  it("edge 15 vùng timeline nhận bàn phím", () => {
    expect(render(tracks(3))).toContain('tabindex="0"');
  });

  it("AC-31 đoạn đã có ghi chú được chấm vàng trên làn Cảnh", () => {
    const markup = render(tracks(3), { notedSegments: [1] });

    expect(markup).toMatch(/data-seg="1"[^>]*class="[^"]*wb-noted/u);
    expect(count(markup, "wb-noted")).toBe(1);
  });

  it("AC-9 làn Cảnh là filmstrip: ảnh đoạn lặp theo chiều ngang, nhãn N · tên và thời lượng", () => {
    const data = tracks(2);
    data.segments[0] = segment(0, { posterUrl: "/p/0.jpg" });
    const markup = render(data);

    expect(markup).toContain("wb-film");
    expect(markup).toContain("background-image:url(/p/0.jpg)");
    expect(markup).toContain("1 · Đoạn 0");
    expect(markup).toContain("10.0s");
    expect(markup).not.toContain("<img src=\"/p/0.jpg\"");
  });

  it("AC-10 khối hẹp chỉ hiện số câu, khối đủ rộng hiện chữ kịch bản", () => {
    const narrow = render(tracks(3), { scale: 6 });
    const wide = render(tracks(3), { scale: 24 });

    expect(narrow).not.toContain(">Câu 0<");
    expect(narrow).toContain(">1<");
    expect(wide).toContain(">Câu 0<");
  });
});
