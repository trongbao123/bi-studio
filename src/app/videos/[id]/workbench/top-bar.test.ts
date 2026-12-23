import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { OwnerActionKind } from "../enums/OwnerActionKind.enum";
import { PrimaryActionKind } from "./enums/PrimaryActionKind.enum";
import { WorkbenchTone } from "./enums/WorkbenchTone.enum";
import type { PrimaryAction } from "./primary-action";
import { WorkbenchTopBar, type WorkbenchTopBarProps } from "./top-bar";

vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => createElement("a", { href }, children) }));

const NONE: PrimaryAction = { kind: PrimaryActionKind.None, label: "", lockedReason: null, reviewKind: null, ownerButton: null };

/** Thanh trên với nút chính cho trước. */
function bar(primary: PrimaryAction, overrides: Partial<WorkbenchTopBarProps> = {}): string {
  const props: WorkbenchTopBarProps = {
    videoId: 12, title: "Chiếc xe đạp", subtitle: "Chuyện đời · Chương 14 · #12", chip: { tone: WorkbenchTone.Warn, text: "Có thay đổi chưa xuất" },
    reviewLabel: "Đã soát", primary, onPrimary: null, isBusy: false, downloadHref: "/api/videos/12/long.mp4?v=81", menuLinks: [{ key: "advanced", label: "Nâng cao", href: "/videos/12?tab=advanced" }],
    onRepublish: null, onHistory: null, isHistoryOpen: false, ...overrides,
  };

  return renderToStaticMarkup(createElement(WorkbenchTopBar, props));
}

/** Số nút chính trong markup. */
function primaryCount(markup: string): number {
  return markup.split("data-wb-primary").length - 1;
}

describe("WorkbenchTopBar", () => {
  it("AC-7 đủ nút Truyện, tên, dòng phụ, chip trạng thái và chip Đã soát", () => {
    const markup = bar(NONE);

    expect(markup).toContain('href="/stories"');
    expect(markup).toContain("Chiếc xe đạp");
    expect(markup).toContain("Chuyện đời · Chương 14 · #12");
    expect(markup).toContain("Có thay đổi chưa xuất");
    expect(markup).toContain("Đã soát");
    expect(markup).toContain('download="long.mp4"');
  });

  it("BR-W4 mỗi trạng thái có đúng MỘT nút chính, hoặc không có", () => {
    const exportAction: PrimaryAction = { ...NONE, kind: PrimaryActionKind.Export, label: "Xuất video" };
    const review: PrimaryAction = { ...NONE, kind: PrimaryActionKind.Review, label: "Duyệt và đăng" };
    const ownerButton = { kind: OwnerActionKind.Rerender, label: "Dựng lại", href: null, lockedReason: null };
    const owner: PrimaryAction = { ...NONE, kind: PrimaryActionKind.Owner, label: "Dựng lại", ownerButton };

    expect([exportAction, review, owner, NONE].map((action) => primaryCount(bar(action)))).toEqual([1, 1, 1, 0]);
  });

  it("L-0004 dựng lại 3 lần cùng props vẫn đúng 1 nút Duyệt và đăng", () => {
    const review: PrimaryAction = { ...NONE, kind: PrimaryActionKind.Review, label: "Duyệt và đăng" };
    for (let round = 0; round < 3; round += 1) {
      const markup = bar(review);

      expect(markup.split("Duyệt và đăng").length - 1).toBe(1);
    }
  });

  it("BR-W4 nút khoá bị vô hiệu, lý do nằm ở dải trạng thái và trong chú thích của nút (không chen cạnh nút)", () => {
    const reason = "Xuất video để áp dụng chỉnh sửa trước khi duyệt.";
    const locked: PrimaryAction = { ...NONE, kind: PrimaryActionKind.Review, label: "Duyệt và đăng", lockedReason: reason };
    const markup = bar(locked);

    expect(markup).toContain(`title="${reason}"`);
    expect(markup).not.toContain("wb-reason");
    expect(markup).toMatch(/<button[^>]*data-wb-primary[^>]*disabled/u);
  });

  it("nút liên kết của hộp Việc là thẻ a, mở YouTube ở tab mới", () => {
    const ownerButton = { kind: OwnerActionKind.Link, label: "Mở YouTube", href: "https://youtu.be/x", lockedReason: null };
    const markup = bar({ ...NONE, kind: PrimaryActionKind.Owner, label: "Mở YouTube", ownerButton });

    expect(markup).toMatch(/<a[^>]*href="https:\/\/youtu.be\/x"[^>]*data-wb-primary|<a[^>]*data-wb-primary[^>]*href="https:\/\/youtu.be\/x"/u);
    expect(markup).toContain('target="_blank"');
  });

  it("menu Nâng cao liệt kê lối vào; Đăng lại chỉ hiện khi có việc đăng lại", () => {
    expect(bar(NONE)).toContain('href="/videos/12?tab=advanced"');
    expect(bar(NONE)).not.toContain("Đăng lại");
    expect(bar(NONE, { onRepublish: vi.fn() })).toContain("Đăng lại");
  });

  it("Lịch sử và Tải về chỉ hiện khi có dữ liệu", () => {
    const plain = bar(NONE, { downloadHref: null, onHistory: null });

    expect(plain).not.toContain("Lịch sử");
    expect(plain).not.toContain("download=");
    expect(bar(NONE, { onHistory: vi.fn() })).toContain("Lịch sử");
  });
});

describe("WorkbenchTopBar khi hộp Việc đã giữ nút chính (AC-6)", () => {
  const ownerButton = { kind: OwnerActionKind.Link, label: "Sửa chương và dựng lại", href: "/chapters/38#edit-held", lockedReason: null };
  const owner: PrimaryAction = { ...NONE, kind: PrimaryActionKind.Owner, label: ownerButton.label, ownerButton };

  it("AC-6 thanh trên chỉ để nút phụ chữ ngắn", () => {
    const markup = bar(owner, { isPrimaryInPane: true });

    expect(primaryCount(markup)).toBe(0);
    expect(markup).not.toContain("wb-cta");
    expect(markup).not.toContain("Sửa chương và dựng lại");
    expect(markup).toMatch(/<a href="\/chapters\/38#edit-held"[^>]*>Sửa chương<\/a>/);
  });
});
