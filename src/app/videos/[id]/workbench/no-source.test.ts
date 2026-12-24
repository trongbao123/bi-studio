import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { NoSource } from "./no-source";
import type { WorkbenchEditorBundle } from "./load-workbench";

vi.mock("@/components/crew/export-review-workspace", () => ({ ExportReviewWorkspace: () => createElement("div", { "data-export-review": "" }) }));

const WORKBENCH_CSS = readFileSync(new URL("./workbench.css", import.meta.url), "utf8");

/** Gói biên tập tối thiểu cho màn chưa có nguồn dựng. */
function bundleOf(overrides: { readOnlyReason?: string | null; downloadUrl?: string | null; currentAssetId?: number | null } = {}): WorkbenchEditorBundle {
  const { readOnlyReason = null, downloadUrl = null, currentAssetId = null } = overrides;

  return { model: { videoId: 7, currentAssetId, readOnlyReason }, desk: { downloadUrl }, assets: {} } as unknown as WorkbenchEditorBundle;
}

/**
 * Nội dung một luật CSS theo selector đúng nguyên văn.
 * @param selector - selector đầu luật
 * @returns phần trong ngoặc nhọn, rỗng khi không có
 */
function ruleOf(selector: string): string {
  const escaped = selector.replace(/[.[\]()]/g, "\\$&");

  return WORKBENCH_CSS.match(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
}

describe("xưởng chưa có nguồn dựng (AC-6)", () => {
  it("AC-6: ghi tiêu đề, lý do và đúng 3 bước kế tiếp", () => {
    const html = renderToStaticMarkup(createElement(NoSource, { editor: bundleOf({ readOnlyReason: "Đang chờ bản dựng có mốc đoạn." }) }));

    expect(html).toContain("Chưa có nguồn dựng");
    expect(html).toContain("Đang chờ bản dựng có mốc đoạn.");
    expect(html.match(/<ol[^>]*class="wb-next"[^>]*>/g)).toHaveLength(1);
    expect((html.match(/<li/g) ?? []).length).toBe(3);
  });

  it("AC-6: không có lý do riêng thì dùng câu giải thích mặc định", () => {
    const html = renderToStaticMarkup(createElement(NoSource, { editor: bundleOf() }));

    expect(html).toContain("chưa chỉnh theo cảnh được");
  });

  it("AC-6: vùng giữa không thêm nút chính; nút Tải về chỉ là nút phụ", () => {
    const html = renderToStaticMarkup(createElement(NoSource, { editor: bundleOf({ downloadUrl: "/api/v.mp4", currentAssetId: 3 }) }));

    expect(html).not.toContain("wb-cta");
    expect(html).toContain("Tải về bản dài");
    expect(html).toContain("data-export-review");
  });

  it("AC-6: khung trống giữ tỉ lệ 16:9 nét đứt, không tràn ngang", () => {
    const rule = ruleOf(".wb-empty-frame");

    expect(rule).toMatch(/aspect-ratio:\s*16\s*\/\s*9/);
    expect(rule).toMatch(/border:\s*1px dashed/);
    expect(rule).toMatch(/min-width:\s*0/);
  });

  it("AC-6: panel trái/phải có gutter 24px (--wb-s5) và token là 24px", () => {
    expect(WORKBENCH_CSS).toMatch(/--wb-s5:\s*24px/);
    const selectors = [".wb-res", ".wb-body", ".wb-grid", ".wb-pane-h"];

    expect(selectors.filter((selector) => !/var\(--wb-s5\)/.test(ruleOf(selector)))).toEqual([]);
  });

  it("AC-6: cột phải đủ rộng 340px trở lên và không tràn ngang", () => {
    expect(WORKBENCH_CSS).toMatch(/--wb-right-w:\s*clamp\(3[4-9]\dpx/);
    expect(ruleOf(".wb-scroll")).toMatch(/overflow-x:\s*hidden/);
  });

  it("AC-6: xưởng dùng màu nhấn bản sắc B, không kế thừa tím của globals", () => {
    const root = ruleOf(".wb-root");

    expect(root).toMatch(/--wb-accent:\s*var\(--ui-accent/);
    expect(WORKBENCH_CSS).toMatch(/\.wb-root \.btn-primary\s*\{[^}]*background:\s*var\(--ui-cta/);
    expect(WORKBENCH_CSS).toMatch(/\.wb-root \.wb-cta\s*\{[^}]*color:\s*var\(--ui-cta-fg/);
  });
});

describe("xưởng cùng bản sắc B (AC-6)", () => {
  it("AC-6: nền panel, vạch và góc lấy token --ui-*, không lấy xanh đen của globals", () => {
    const root = ruleOf(".wb-root");

    expect(root).toMatch(/--wb-panel:\s*var\(--ui-panel/);
    expect(root).toMatch(/--wb-panel-2:\s*var\(--ui-panel-2/);
    expect(root).toMatch(/--wb-line:\s*var\(--ui-line/);
    expect(root).toMatch(/--wb-r:\s*var\(--ui-r-card/);
    expect(root).toMatch(/--panel:\s*var\(--ui-panel/);
    expect(root).toMatch(/--radius-2xl:\s*var\(--ui-r-card/);
  });

  it("AC-6: liên kết Mở chương dùng màu nhấn, không cyan", () => {
    expect(ruleOf(".wb-lnk")).toMatch(/color:\s*var\(--wb-accent\)/);
  });
});
