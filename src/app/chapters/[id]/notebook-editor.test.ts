import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { replaceBlockText, splitBlocks } from "./held-blocks";
import { NotebookEditor, type NotebookEditorProps } from "./notebook-editor";

const ORIGINAL = splitBlocks("Bữa tối đầu năm.\n\nBà Hạnh năm nay 67 tuổi.\n\nĐêm đó bà không dọn.\n\nGần sáng bà ngồi bên cửa sổ.");

/** Markup của trình sửa với props cho trước. */
function render(overrides: Partial<NotebookEditorProps> = {}): string {
  const props: NotebookEditorProps = {
    blocks: ORIGINAL, originalBlocks: ORIGINAL, blockActs: [1, 1, 3, 4], actLabels: ["Bữa tối", "Tiếng đũa", "Cái vali", "Sổ đỏ"], warningBlocks: [1],
    openActs: [1], editingIndex: null, isLocked: false, onToggleAct: vi.fn(), onGoToAct: vi.fn(), onOpenAll: vi.fn(), onCloseAll: vi.fn(), onEdit: vi.fn(), onStopEdit: vi.fn(), onChangeBlock: vi.fn(), onMove: vi.fn(), ...overrides,
  };

  return renderToStaticMarkup(createElement(NotebookEditor, props));
}

describe("NotebookEditor (AC-4, AC-10)", () => {
  it("AC-10: chỉ hồi mở có khối chữ; hồi gập là một dòng có tên, số từ, trích đầu và aria-expanded=false", () => {
    const html = render();

    expect(html).toContain("Bà Hạnh năm nay 67 tuổi.");
    expect(html).not.toContain(`id="held-block-2"`);
    expect(html).toMatch(/aria-expanded="false"[^>]*>[\s\S]*?Hồi 3/);
    expect(html).toContain("Đêm đó bà không dọn.");
    expect(html).toMatch(/aria-expanded="true"/);
  });

  it("AC-10: mục lục hồi có Mở tất cả / Gập tất cả và đánh dấu hồi có cảnh báo", () => {
    const html = render();

    expect(html).toContain('aria-label="Mục lục hồi"');
    expect(html).toContain("Mở tất cả");
    expect(html).toContain("Gập tất cả");
    expect(html).toMatch(/data-warning="true"[^>]*>[^<]*Hồi 1|Hồi 1[\s\S]*?data-warning="true"/);
  });

  it("AC-4: khối đọc như chữ sách, vào được bằng bàn phím (role=button, tabIndex=0); khối cảnh báo có data-warning", () => {
    const html = render();

    expect(html).toMatch(/class="ch-nb-block"[^>]*role="button"[^>]*tabindex="0"|role="button"[^>]*tabindex="0"[^>]*class="ch-nb-block"/);
    expect(html).toContain('data-warning="true"');
  });

  it("AC-4: khối đang sửa là ô tự dãn không thanh cuộn; Esc/Tab được gợi ý", () => {
    const html = render({ editingIndex: 1 });

    expect(html).toMatch(/<textarea[^>]*class="ch-nb-field"/);
    expect(html).toContain("Esc");
    expect(html).toContain("Tab");
    expect(html).toContain("Bà Hạnh năm nay 67 tuổi.");
  });

  it("AC-4: khối đã sửa so với bản gốc có dấu data-edited", () => {
    const edited = replaceBlockText(ORIGINAL, 1, "Bà Hạnh năm nay 68 tuổi.");
    const html = render({ blocks: edited });

    expect(html).toContain('data-edited="true"');
    expect(html).toContain("68 tuổi");
  });

  it("AC-4: đang lưu thì khối khoá, không vào chế độ sửa", () => {
    expect(render({ isLocked: true })).not.toContain('role="button"');
  });

  it("AC-10: không có dữ liệu hồi thì cả kịch bản là một nhóm mở sẵn", () => {
    const html = render({ blockActs: [], actLabels: [], openActs: [] });

    expect(html).toContain("Bà Hạnh năm nay 67 tuổi.");
    expect(html).not.toContain("Mở tất cả");
  });

  it("AC-4: đang lưu thì khối đang sửa hết là ô gõ, chỉ còn chữ", () => {
    const html = render({ editingIndex: 1, isLocked: true });

    expect(html).not.toContain("<textarea");
    expect(html).toContain("Bà Hạnh năm nay 67 tuổi.");
  });
});
