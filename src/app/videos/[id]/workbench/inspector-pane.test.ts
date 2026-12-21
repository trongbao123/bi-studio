import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { OwnerActionKind } from "../enums/OwnerActionKind.enum";
import { OwnerTone } from "../enums/OwnerTone.enum";
import { SegmentState } from "@/lib/storyboard/enums/SegmentState.enum";
import { InspectorPane, type InspectorPaneProps } from "./inspector-pane";
import type { WorkbenchSegment } from "./workbench-tracks";

vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => createElement("a", { href }, children) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));
vi.mock("@/app/actions", () => ({ rerenderAction: vi.fn(), retryPublishAction: vi.fn() }));
vi.mock("@/app/studio/actions", () => ({ approveVideo: vi.fn(), returnVideo: vi.fn(), returnVideoWithNotes: vi.fn() }));
vi.mock("../edit/actions", () => ({ saveRadioEdit: vi.fn(), undoRadioEdit: vi.fn() }));
vi.mock("../edit/suggestion-client", () => ({ suggestRadioLine: vi.fn() }));

const SEGMENT: WorkbenchSegment = {
  index: 2, start: 20, end: 30, label: "Ngoài sân", posterUrl: "/p/2.jpg", frame: undefined, state: SegmentState.Done, needsTts: false, hasTimecode: true,
};

const BOX = {
  tone: OwnerTone.Waiting, badge: "Đến lượt bạn", heading: "Xem xong thì quyết định", body: "Video đã dựng xong.",
  primary: { kind: OwnerActionKind.Approve, label: "Duyệt và đăng", href: null, lockedReason: null }, secondary: null, canReturn: true,
};

/** Markup của inspector với dữ liệu cho trước. */
function render(overrides: Partial<InspectorPaneProps> = {}): string {
  const props: InspectorPaneProps = {
    videoId: 12, assetId: 81, box: BOX, segments: [SEGMENT], cues: [], selectedSegment: 2, selectedCue: undefined, hasVideo: true, editor: null,
    notes: {}, isHistoryOpen: false, videoPanel: createElement("section", null, "KHỐI-QC-TIÊU-ĐỀ"), scene: null,
    onNoteChange: vi.fn(), onStep: vi.fn(), onSelectCue: vi.fn(), onFilterScene: vi.fn(), onPlaySegment: vi.fn(), ...overrides,
  };

  return renderToStaticMarkup(createElement(InspectorPane, props));
}

describe("InspectorPane", () => {
  it("AC-16 mặc định tab Đoạn đang chọn: đầu thẻ, chữ đoạn, nút Phát đoạn này, ô ghi chú", () => {
    const markup = render();

    expect(markup).toContain("Đoạn 3 · Ngoài sân");
    expect(markup).toContain("Phát đoạn này");
    expect(markup).toContain("Ghi chú cho đoạn này");
    expect(markup).not.toContain("KHỐI-QC-TIÊU-ĐỀ");
  });

  it("B7 nhãn cảm xúc của đoạn (sceneLabel) hiện ở đầu thẻ", () => {
    const markup = render({ segments: [{ ...SEGMENT, sceneLabel: "Lo âu" }] });

    expect(markup).toContain("Lo âu");
  });

  it("AC-31 ghi chú khoá kèm lý do khi video không ở trạng thái Trả về được", () => {
    const markup = render({ box: { ...BOX, canReturn: false } });

    expect(markup).toContain("Ghi chú đoạn dùng được khi video chờ bạn duyệt.");
    expect(markup).not.toContain("<textarea");
  });

  it("AC-17 không có đoạn -> mặc định tab Cả video với khối QC/tiêu đề và hộp Việc", () => {
    const markup = render({ segments: [], selectedSegment: undefined });

    expect(markup).toContain("KHỐI-QC-TIÊU-ĐỀ");
    expect(markup).toContain("Xem xong thì quyết định");
    expect(markup).toContain('aria-selected="true"');
  });

  it("RV-1 tab Cả video không còn nút Duyệt thứ hai: chỉ nút chính ở thanh trên được duyệt", () => {
    const markup = render({ segments: [], selectedSegment: undefined });

    expect(markup).toContain("Xem xong thì quyết định");
    expect(markup).not.toContain("Duyệt và đăng");
  });

  it("AC-41 ghi chú đã gõ hiện lại trong ô, giữ qua đổi tab", () => {
    expect(render({ notes: { 2: "ảnh lệch" } })).toContain("ảnh lệch");
  });
});
