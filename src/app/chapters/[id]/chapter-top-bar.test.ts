import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { chapterMenuItems, chapterPrimaryAction } from "@/lib/story/chapter-page-state";
import { ChapterPageState } from "@/lib/story/enums/ChapterPageState.enum";
import { ChapterPrimaryKind } from "@/lib/story/enums/ChapterPrimaryKind.enum";
import { ChapterTopBar } from "./chapter-top-bar";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }) }));

const base = { chapterId: 40, number: 40, seriesId: 3, seriesTitle: "Chuyện Đời Lắng Đọng", words: 26_955, previous: { id: 39, number: 39 }, next: { id: 41, number: 41 }, videoId: null as number | null };

const render = (state: ChapterPageState, overrides: Partial<{ hasContent: boolean; blockedReason: string | null; videoId: number | null; previous: null; next: null }> = {}) => {
  const facts = { ...base, hasContent: true, blockedReason: null, ...overrides };
  const primary = chapterPrimaryAction({ state, hasContent: facts.hasContent, blockedReason: facts.blockedReason, videoId: facts.videoId, progress: null });
  const menuItems = chapterMenuItems({ state, primaryKind: primary.kind, videoId: facts.videoId });
  return renderToStaticMarkup(createElement(ChapterTopBar, { ...facts, state, primary, menuItems }));
};
const primaries = (html: string) => [...html.matchAll(/data-primary="([a-z-]+)"/g)].map((match) => match[1]);

describe("AC-1 đúng MỘT nút chính ở thanh trên", () => {
  it("mỗi trạng thái có đúng một nút chính với nhãn theo bảng", () => {
    expect(primaries(render(ChapterPageState.Outline))).toEqual([ChapterPrimaryKind.Write]);
    expect(render(ChapterPageState.Outline)).toContain("Viết chương");
    expect(primaries(render(ChapterPageState.Error))).toEqual([ChapterPrimaryKind.Write]);
    expect(render(ChapterPageState.Error)).toContain("Viết lại");
    expect(primaries(render(ChapterPageState.Held, { videoId: 9 }))).toEqual([ChapterPrimaryKind.SaveHeld]);
    expect(render(ChapterPageState.Held, { videoId: 9 })).toContain('form="edit-held"');
    expect(primaries(render(ChapterPageState.PendingReview))).toEqual([ChapterPrimaryKind.Approve]);
    expect(primaries(render(ChapterPageState.Approved, { videoId: 9 }))).toEqual([ChapterPrimaryKind.ViewVideo]);
    expect(primaries(render(ChapterPageState.Writing))).toEqual([ChapterPrimaryKind.Busy]);
  });

  it("Writing: nút tắt kèm nhãn; PendingReview bị chặn: nút tắt kèm lý do cho trình đọc màn hình", () => {
    const writing = render(ChapterPageState.Writing);
    expect(writing).toMatch(/disabled=""[^>]*>[^<]*Đang viết/);
    const blocked = render(ChapterPageState.PendingReview, { blockedReason: "Kịch bản còn lỗi sự thật" });
    expect(blocked).toMatch(/disabled=""/);
    expect(blocked).toContain("Kịch bản còn lỗi sự thật");
    expect(blocked).toContain('aria-describedby="approve-reason-40"');
  });

  it("PendingReview không chữ: nút Duyệt tắt", () => {
    expect(render(ChapterPageState.PendingReview, { hasContent: false })).toMatch(/disabled=""[^>]*>[^<]*Duyệt chương/);
  });

  it("Approved có video: Xem video là liên kết + Bỏ duyệt phụ; không video: không nút chính, vẫn có Bỏ duyệt", () => {
    const withVideo = render(ChapterPageState.Approved, { videoId: 9 });
    expect(withVideo).toContain('href="/videos/9"');
    expect(withVideo).toContain("Xem video");
    expect(withVideo).toContain("Bỏ duyệt");
    const without = render(ChapterPageState.Approved);
    expect(primaries(without)).toEqual([]);
    expect(without).toContain("Bỏ duyệt");
  });
});

describe("AC-2/AC-3 mũi tên chương, menu ba chấm, chip", () => {
  it("mũi tên có aria-label 'Chương n' và tắt ở hai đầu", () => {
    const middle = render(ChapterPageState.PendingReview);
    expect(middle).toContain('aria-label="Chương 39"');
    expect(middle).toContain('href="/chapters/41"');
    const first = render(ChapterPageState.PendingReview, { previous: null });
    expect(first).not.toContain('aria-label="Chương 39"');
    expect(first).toContain('aria-disabled="true"');
    const last = render(ChapterPageState.PendingReview, { next: null });
    expect(last).not.toContain('aria-label="Chương 41"');
  });

  it("menu ⋯ có nhãn, chứa Bảng chương → /series/{id}; Held có Xem tiến trình video", () => {
    const html = render(ChapterPageState.Held, { videoId: 9 });
    expect(html).toContain('aria-label="Thêm hành động"');
    expect(html).toContain('href="/series/3"');
    expect(html).toContain("Bảng chương");
    expect(html).toContain('href="/videos/9"');
    expect(html).toContain("Xem tiến trình video");
  });

  it("đường dẫn truyện, chip trạng thái bằng chữ và số từ", () => {
    const html = render(ChapterPageState.PendingReview);
    expect(html).toContain('href="/series/3"');
    expect(html).toContain("Chuyện Đời Lắng Đọng");
    expect(html).toContain("Chương 40");
    expect(html).toContain("Chờ duyệt");
    expect(html).toContain("26.955 từ");
  });
});
