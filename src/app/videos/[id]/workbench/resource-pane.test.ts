import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SegmentState } from "@/lib/storyboard/enums/SegmentState.enum";
import { ResourcePane, type ResourcePaneProps } from "./resource-pane";
import type { WorkbenchSegment } from "./workbench-tracks";

vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => createElement("a", { href }, children) }));

/** Đoạn mẫu. */
function segment(index: number, overrides: Partial<WorkbenchSegment> = {}): WorkbenchSegment {
  return { index, start: index * 10, end: index * 10 + 10, label: `Cảnh ${index}`, posterUrl: `/p/${index}.jpg`, frame: undefined, state: SegmentState.Done, needsTts: false, hasTimecode: true, ...overrides };
}

/** Markup của cột trái. */
function render(overrides: Partial<ResourcePaneProps> = {}): string {
  const props: ResourcePaneProps = {
    chapterTitle: "Chương 14 · Chiếc xe đạp", chapterHref: "/chapters/93", narrationUrl: "/api/videos/12/narration.m4a?v=9", narratorLabel: "Giọng người kể",
    segments: [segment(0), segment(1, { needsTts: true }), segment(2, { state: SegmentState.Wait, posterUrl: null })], cueCount: 573, wordCount: 17018, duration: 5404,
    music: ["Quiet Fields (piano)"], hasPortraits: false, selectedSegment: 1, onSelect: vi.fn(), ...overrides,
  };

  return renderToStaticMarkup(createElement(ResourcePane, props));
}

describe("ResourcePane", () => {
  it("AC-19 Kịch bản: chương, số câu và từ, link Mở chương", () => {
    const markup = render();

    expect(markup).toContain("Chương 14 · Chiếc xe đạp");
    expect(markup).toContain("573 câu");
    expect(markup).toContain("17.018 từ");
    expect(markup).toContain('href="/chapters/93"');
  });

  it("AC-19 Giọng: nhãn, thời lượng và nút nghe khi có bản thu; không bản thu thì giải thích", () => {
    expect(render()).toContain("1:30:04");
    expect(render()).toContain("Nghe bản thu");
    expect(render({ narrationUrl: null })).toContain("Chưa có bản thu");
  });

  it("AC-37 Ảnh cảnh: lưới thật, bấm chọn đoạn, đoạn chọn được đánh dấu, đoạn chờ là ô sọc", () => {
    const markup = render();

    expect(markup).toContain('data-thumb="0"');
    expect(markup).toMatch(/data-thumb="1"[^>]*aria-pressed="true"/u);
    expect(markup).toContain("wb-wait");
  });

  it("AC-37 không ảnh nhân vật riêng được nói rõ; rỗng khi chưa có đoạn", () => {
    expect(render()).toContain("không có ảnh nhân vật riêng");
    expect(render({ segments: [] })).toContain("Chưa có ảnh cảnh");
  });

  it("AC-12 Nhạc: danh sách tên hoặc báo chưa có thông tin âm thanh", () => {
    expect(render()).toContain("Quiet Fields (piano)");
    expect(render({ music: [] })).toContain("Chưa có thông tin âm thanh");
  });
});
