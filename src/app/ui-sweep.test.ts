import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Đọc một file trong `src`.
 * @param parts - các phần đường dẫn dưới `src`
 * @returns nội dung file
 */
function sourceOf(...parts: string[]): string {
  return readFileSync(join(process.cwd(), "src", ...parts), "utf8");
}

const workbenchCss = sourceOf("app", "videos", "[id]", "workbench", "workbench.css");
const chapterCss = sourceOf("app", "chapters", "[id]", "chapter.css");
const agentsCss = sourceOf("app", "studio", "ai", "agents.css");
const shellCss = sourceOf("app", "studio", "shell.css");

describe("UI-SWEEP khối chữ không dính nhau", () => {
  it("tên video và dòng phụ ở thanh trên của xưởng có khoảng cách", () => {
    expect(workbenchCss).toMatch(/\.wb-title \{[^}]*\bgap: [2-9]px/u);
  });

  it("nút Nhờ AI sửa cách nhóm Thuộc tính", () => {
    expect(workbenchCss).toMatch(/\.wb-legacy \{[^}]*\bgap: var\(--wb-s[3-5]\)/u);
  });

  it("agents.css không xoá lề của đoạn văn, để class khoảng cách của Tailwind còn tác dụng", () => {
    expect(agentsCss).not.toMatch(/\.ag-root p\s*\{\s*margin:\s*0/u);
  });

  it("ca âm: agents.css vẫn giữ khoảng cách riêng của đầu trang Đội AI", () => {
    expect(agentsCss).toContain(".ag-pagehead .ag-hello p{margin-top:");
  });

  it("tên bước và giờ ở dải quy trình của trang chương có khoảng cách", () => {
    expect(chapterCss).toMatch(/\.ch \.ch-step \{[^}]*\brow-gap: [2-9]px/u);
  });

  it("biểu tượng và chữ của bìa truyện xếp dọc có khoảng cách", () => {
    expect(sourceOf("app", "stories", "stories.css")).toMatch(/\.st-poster-text \{[^}]*display: grid;[^}]*gap: var\(--ui-s[2-4]\)/u);
  });
});

describe("UI-SWEEP xưởng video trên điện thoại", () => {
  it("khối cho màn hẹp nằm sau luật container-type: size, để khung phát không bị ép về 0", () => {
    const lastSize = workbenchCss.lastIndexOf("container-type: size");
    const narrow = workbenchCss.slice(lastSize).match(/@media \(max-width: 1023px\) \{([\s\S]*?)\n\}/u)?.[1] ?? "";
    expect(narrow).toMatch(/\.wb-center \{[^}]*container-type: inline-size/u);
    expect(narrow).toMatch(/\.wb-stage \{[^}]*container-type: inline-size/u);
    expect(narrow).toMatch(/\.wb-ctl \{[^}]*flex-wrap: wrap/u);
  });
});

describe("UI-SWEEP chữ đọc được", () => {
  it("đầu cột Chương có nền đặc, dòng cuộn phía dưới không lộ qua", () => {
    expect(chapterCss).toMatch(/\.ch \.ch-lhead \{[^}]*background: linear-gradient\(var\(--ch-panel\), var\(--ch-panel\)\), var\(--ch-bg\)/u);
  });

  it("hàng chương đang mở đặt chip xuống dòng dưới, tên chương dùng hết bề ngang", () => {
    expect(chapterCss).toMatch(/\.ch \.ch-chap\.cur \.ch-chip \{[^}]*grid-column: 2/u);
  });

  it("chữ Hồi chỉ dùng màu tối khi hồi đã đọc hết", () => {
    expect(chapterCss).toMatch(/\.ch \.ch-seg5\.read span \{[^}]*color: #0b0d12/u);
    expect(chapterCss).toMatch(/\.ch \.ch-seg5 span \{[^}]*color: var\(--foreground\)/u);
  });

  it("số việc và nhãn kênh dùng chữ tối trên nền sáng", () => {
    expect(shellCss).toMatch(/\.ui-mark \{[^}]*background: var\(--ui-accent\); color: #1a0f02/u);
    expect(shellCss).toMatch(/\.today-badge \{[^}]*background: var\(--ui-bad\); color: #1a0509/u);
  });

  it("chữ ngoài thẻ ở trang đăng nhập có nền riêng, không chìm vào cảnh 3D", () => {
    expect(sourceOf("app", "login", "page.tsx").match(/login-legible/gu)).toHaveLength(2);
    expect(sourceOf("app", "globals.css")).toMatch(/\.login-legible \{[^}]*background:/u);
  });
});

describe("UI-SWEEP đầu trang và trang trống", () => {
  it("tiêu đề trang xuống dòng trên điện thoại thay vì bị cắt còn vài chữ", () => {
    const header = sourceOf("components", "ui", "page-header.tsx");
    expect(header).toContain("flex-wrap");
    expect(header).toContain("max-sm:basis-full");
  });

  it("đường dẫn không có thật hiện trang tiếng Việt", () => {
    expect(existsSync(join(process.cwd(), "src", "app", "not-found.tsx"))).toBe(true);
    expect(sourceOf("app", "not-found.tsx")).toContain("Không tìm thấy trang");
  });

  it("chương chưa có lượt chấm hiện lời giải thích, không phải 404", () => {
    expect(sourceOf("app", "studio", "script-review", "[chapterId]", "page.tsx")).toContain("Chương này chưa có lượt chấm");
  });
});