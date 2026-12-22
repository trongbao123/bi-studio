import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const HOME_CSS = readFileSync(new URL("./_home/home.css", import.meta.url), "utf8");
const TOKEN_CSS = readFileSync(new URL("./ui-tokens.css", import.meta.url), "utf8");
const SHELL_CSS = readFileSync(new URL("./studio/shell.css", import.meta.url), "utf8");

/** Mọi cỡ chữ px nhỏ hơn 13,5 trong một đoạn CSS. */
function tooSmallSizes(css: string): string[] {
  return [...css.matchAll(/font-size:\s*([\d.]+)px/g)].map((match) => match[1]).filter((size) => Number(size) < 13.5);
}

describe("cỡ chữ tối thiểu của dashboard", () => {
  it("token chữ phụ --ui-t4 ≥ 13,5px", () => {
    const size = Number(TOKEN_CSS.match(/--ui-t4:\s*([\d.]+)px/)?.[1]);
    expect(size).toBeGreaterThanOrEqual(13.5);
  });

  it("trang Hôm nay không có chữ nhỏ hơn 13,5px", () => {
    expect(tooSmallSizes(HOME_CSS)).toEqual([]);
  });

  it("khối menu trái mới (từ dấu STUDIO-HOME) không có chữ nhỏ hơn 13,5px", () => {
    const block = SHELL_CSS.slice(SHELL_CSS.indexOf("STUDIO-HOME"));
    expect(tooSmallSizes(block)).toEqual([]);
  });

  it("chữ chính của lịch và Giờ đẹp là 15px", () => {
    expect(HOME_CSS).toMatch(/\.ui-ag-ev\s*\{[^}]*font-size:\s*15px/);
    expect(HOME_CSS).toMatch(/\.ui-best\s*\{[^}]*font-size:\s*15px/);
  });
});

describe("bố cục dòng việc ở màn laptop", () => {
  it("≤1500px đưa điểm/chip/nút xuống hàng dưới (tw main / foot foot) để tiêu đề đọc đủ", () => {
    const block = HOME_CSS.match(/@media \(max-width: 1500px\) \{\s*\.ui-task[^}]*\}/)?.[0] ?? "";
    expect(block).toMatch(/grid-template-areas:\s*"tw main" "foot foot"/);
  });
});

describe("menu thu gọn vẫn báo cảnh báo", () => {
  it("cảnh báo của ô máy khi thu gọn hiện chấm đỏ chứ không bị ẩn", () => {
    const rule = SHELL_CSS.match(/data-collapsed=true\] \.ui-machine-alert \{([^}]*)\}/)?.[1] ?? "";
    expect(rule).not.toContain("display: none");
    expect(rule).toContain("font-size: 0");
  });
});
