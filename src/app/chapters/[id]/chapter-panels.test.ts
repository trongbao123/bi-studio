import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChapterActState } from "@/lib/story/enums/ChapterActState.enum";
import { ChapterCastSource } from "@/lib/story/enums/ChapterCastSource.enum";
import { ChapterCastTrait } from "@/lib/story/enums/ChapterCastTrait.enum";
import { ChapterFlowDetail } from "@/lib/story/enums/ChapterFlowDetail.enum";
import { ChapterFlowStatus } from "@/lib/story/enums/ChapterFlowStatus.enum";
import { ChapterFlowStepId } from "@/lib/story/enums/ChapterFlowStepId.enum";
import { ChapterFlowTargetKind } from "@/lib/story/enums/ChapterFlowTargetKind.enum";
import { ChapterSideTab } from "@/lib/story/enums/ChapterSideTab.enum";
import type { ChapterListRow } from "@/lib/story/chapter-list";
import { ActTimeline } from "./act-timeline";
import { ChapterActCards } from "./chapter-act-cards";
import { ChapterCastPanel } from "./chapter-cast-panel";
import { ChapterFlowBar } from "./chapter-flow-bar";
import { ChapterOutlineTable } from "./chapter-outline-table";
import { ChapterSidePanel } from "./chapter-side-panel";
import { ChapterSidebar } from "./chapter-sidebar";
import type { ActView } from "./chapter-view";

const LABELS = ["Bến xe", "Căn phòng", "Zalo", "Bữa cơm", "Giỗ bố"];
const SHARES = [20, 17, 9, 34, 20];
const STATES = [ChapterActState.Done, ChapterActState.Done, ChapterActState.Weak, ChapterActState.Writing, ChapterActState.Pending];
const acts = (): ActView[] => SHARES.map((share, index) => ({
  act: index + 1, label: LABELS[index], share, written: index < 3 ? 1000 * (index + 1) : 0, target: 2000 * (index + 1), state: STATES[index],
  beats: [`nhịp ${index + 1}a`, `nhịp ${index + 1}b`, `nhịp ${index + 1}c`],
}));
const row = (number: number, status: ChapterListRow["status"], words: number): ChapterListRow => ({ id: number * 10, number, title: `Tiêu đề rất dài của chương ${number}`, status, words });

describe("AC-8/AC-16 ActTimeline", () => {
  const html = renderToStaticMarkup(createElement(ActTimeline, { acts: acts(), totalWords: 6000, targetWords: 25000 }));

  it("5 khối flex-grow theo LIFE_ACT_SHARES, aria-label 'Hồi n, x%, trạng thái'", () => {
    expect(html).toContain("flex:20 1 0");
    expect(html).toContain("flex:34 1 0");
    expect(html).toContain('aria-label="Hồi 1, 20%, đã viết"');
    expect(html).toContain('aria-label="Hồi 3, 9%, Doctor chấm yếu nhất"');
    expect(html).toContain('aria-label="Hồi 4, 34%, đang viết"');
    expect(html).toContain('aria-label="Hồi 5, 20%, chưa viết"');
  });

  it("hồi đang viết và hồi yếu nhất có lớp riêng; mỗi khối chỉ hiện tối đa 2 nhịp; tổng và chú giải", () => {
    expect(html).toContain("ch-tl-act writing");
    expect(html).toContain("ch-tl-act weak");
    expect(html).toContain("nhịp 1a");
    expect(html).toContain("nhịp 1b");
    expect(html).not.toContain("nhịp 1c");
    expect(html).toContain("1.000 / ≈2.000");
    expect(html).toContain("6.000 / ≈ 25.000 từ");
    expect(html).toContain("20 · 17 · 9 · 34 · 20");
    expect(html).toContain("Doctor yếu nhất");
  });
});

describe("AC-3/AC-4 ChapterSidebar", () => {
  const rows = [row(1, "approved", 23_751), row(2, "draft", 26_955), row(3, "outline", 0)];
  const summary = { approved: 1, pending: 1, outline: 1, total: 3 };
  const html = renderToStaticMarkup(createElement(ChapterSidebar, {
    rows, currentId: 20, summary, acts: acts(), current: { label: "Chờ duyệt", tone: "warn", words: 26_955 },
  }));

  it("tóm tắt đầu cột, số chương, title đầy đủ, số từ hoặc 'chưa viết', liên kết", () => {
    expect(html).toContain("1 đã duyệt · 1 chờ duyệt · 1 dàn ý");
    expect(html).toContain('title="Tiêu đề rất dài của chương 1"');
    expect(html).toContain("23.751 từ");
    expect(html).toContain("chưa viết");
    expect(html).toContain('href="/chapters/10"');
  });

  it("chương hiện tại có aria-current, chip trạng thái và cây 5 hồi (Hồi n, %, số từ, nhãn)", () => {
    expect(html).toContain('aria-current="page"');
    expect(html).toContain("Chờ duyệt");
    expect(html).toContain("Hồi 1");
    expect(html).toContain("20%");
    expect(html).toContain("1.000");
    expect(html).toContain("chưa viết");
  });

  it("chấm trạng thái đọc bằng tiếng Việt, không lộ mã enum", () => {
    expect(html).toContain('aria-label="Đã duyệt"');
    expect(html).toContain('aria-label="Chờ duyệt"');
    expect(html).toContain('aria-label="Dàn ý"');
    expect(html).not.toContain('aria-label="approved"');
    expect(html).not.toContain('aria-label="draft"');
  });

  it("truyện không có hồi: không có cây hồi", () => {
    const flat = renderToStaticMarkup(createElement(ChapterSidebar, { rows, currentId: 20, summary, acts: null, current: { label: "Chờ duyệt", tone: "warn", words: 26_955 } }));
    expect(flat).not.toContain("ch-tree");
  });
});

describe("AC-11 ChapterCastPanel", () => {
  it("có hồ sơ: tên, vai, bốn đặc điểm đánh dấu AI", () => {
    const html = renderToStaticMarkup(createElement(ChapterCastPanel, {
      cast: { source: ChapterCastSource.Bible, members: [{ name: "Bà Sen", role: "mẹ", traits: [{ trait: ChapterCastTrait.Want, value: "giữ chỗ ở", fromAi: true }] }] },
    }));
    expect(html).toContain("Bà Sen");
    expect(html).toContain("mẹ");
    expect(html).toContain("Muốn");
    expect(html).toContain("giữ chỗ ở");
    expect(html).toContain("✦ AI");
  });

  it("chỉ có tên: ghi 'tách từ dàn ý'; không tên: ghi chú trống", () => {
    const named = renderToStaticMarkup(createElement(ChapterCastPanel, { cast: { source: ChapterCastSource.Outline, members: [{ name: "Sen", role: null, traits: [] }] } }));
    expect(named).toContain("tách từ dàn ý");
    expect(named).not.toContain("✦ AI");
    const none = renderToStaticMarkup(createElement(ChapterCastPanel, { cast: { source: ChapterCastSource.None, members: [] } }));
    expect(none).toContain("Chưa có nhân vật");
  });
});

describe("AC-12 thẻ hồi và bảng dàn ý", () => {
  it("chuyện đời: thẻ 5 hồi kèm %, mục tiêu và nhịp", () => {
    const html = renderToStaticMarkup(createElement(ChapterActCards, { acts: acts(), beats: [] }));
    expect(html).toContain("Hồi 1");
    expect(html).toContain("20% · ≈2.000 từ");
    expect(html).toContain("nhịp 2a");
  });

  it("không phải chuyện đời: một danh sách nhịp, không thẻ hồi; dàn ý 0 nhịp → 'Chưa có nhịp'", () => {
    const flat = renderToStaticMarkup(createElement(ChapterActCards, { acts: null, beats: ["a", "b"] }));
    expect(flat).not.toContain("Hồi 1");
    expect(flat).toContain("<li>a</li>");
    const empty = renderToStaticMarkup(createElement(ChapterActCards, { acts: null, beats: [] }));
    expect(empty).toContain("Chưa có nhịp");
  });

  it("bảng dàn ý: mỗi hồi một hàng kèm trạng thái và số từ, có dòng tổng", () => {
    const html = renderToStaticMarkup(createElement(ChapterOutlineTable, { acts: acts(), beats: [], totalWords: 6000 }));
    expect(html).toContain("<table");
    expect(html).toContain("Hồi 3");
    expect(html).toContain("Cần xem");
    expect(html).toContain("6.000");
  });
});

describe("AC-7/AC-16 ChapterSidePanel", () => {
  const html = renderToStaticMarkup(createElement(ChapterSidePanel, {
    chapterId: 7, defaultTab: ChapterSideTab.Feedback, cast: createElement("p", null, "NHÂN-VẬT"), feedback: createElement("p", null, "GÓP-Ý"), tools: createElement("p", null, "CÔNG-CỤ"),
  }));

  it("role=tablist, 3 tab, tab mặc định aria-selected, tab khác không", () => {
    expect(html).toContain('role="tablist"');
    expect(html.match(/role="tab"/g)).toHaveLength(3);
    expect(html).toMatch(/aria-selected="true"[^>]*>Góp ý &amp; Doctor/);
    expect(html).toMatch(/aria-selected="false"[^>]*>Nhân vật/);
  });

  it("cả ba panel cùng được dựng (giữ chữ đang gõ), panel không chọn bị ẩn, mỗi panel có key/id riêng (L-0004)", () => {
    expect(html).toContain("NHÂN-VẬT");
    expect(html).toContain("CÔNG-CỤ");
    expect(html.match(/role="tabpanel"/g)).toHaveLength(3);
    expect(html.match(/hidden=""/g)).toHaveLength(2);
    expect(html).toContain('id="chapter-7-panel-cast"');
    expect(html).toContain('id="chapter-7-panel-tools"');
  });
});

describe("dải quy trình", () => {
  const LABELS_BY_ID: Record<string, string> = { outline: "Dàn ý", doctor: "Doctor", approve: "Duyệt", voice: "Giọng đọc", publish: "Đăng YouTube", render: "Dựng phim" };
  const step = (id: ChapterFlowStepId, status: ChapterFlowStatus, kind: ChapterFlowTargetKind, href: string | null, detail = "–") => ({ id, label: LABELS_BY_ID[id], status, detail: { code: ChapterFlowDetail.Text, text: detail }, target: { kind, href } });
  const steps = [
    step(ChapterFlowStepId.Outline, ChapterFlowStatus.Done, ChapterFlowTargetKind.Cards, null, "18/12 14:02"),
    step(ChapterFlowStepId.Doctor, ChapterFlowStatus.Review, ChapterFlowTargetKind.DoctorTab, null, "74 · cần xem"),
    step(ChapterFlowStepId.Approve, ChapterFlowStatus.Current, ChapterFlowTargetKind.ReadView, null, "Chờ bạn duyệt"),
    step(ChapterFlowStepId.Voice, ChapterFlowStatus.Done, ChapterFlowTargetKind.Video, "/videos/9#voice"),
    step(ChapterFlowStepId.Publish, ChapterFlowStatus.Upcoming, ChapterFlowTargetKind.None, null),
    step(ChapterFlowStepId.Render, ChapterFlowStatus.Failed, ChapterFlowTargetKind.External, "https://studio.youtube.com/video/x/edit", "Giữ lại"),
  ];
  const html = renderToStaticMarkup(createElement(ChapterFlowBar, { steps }));

  it("nav có nhãn, bước hiện tại aria-current=step, mô tả đủ trạng thái bằng chữ", () => {
    expect(html).toContain('aria-label="Quy trình chương"');
    expect(html).toContain('aria-current="step"');
    expect(html).toContain("Doctor: xong, cần xem, 74 · cần xem");
    expect(html).toContain("Dàn ý");
  });

  it("bước trong trang là nút, bước video là liên kết, bước ngoài mở tab mới, bước chưa tới không bấm được", () => {
    expect(html).toContain('href="/videos/9#voice"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noreferrer"');
    expect(html).toContain('aria-disabled="true"');
    expect(html.match(/<button/g)?.length).toBe(3);
  });
});
