import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const CSS = readFileSync(new URL("./chapter.css", import.meta.url), "utf8");

/**
 * Nội dung luật CSS đầu tiên có selector chứa chuỗi cho trước.
 * @param selector - selector cần tìm
 * @returns phần trong ngoặc nhọn, rỗng khi không có
 */
function ruleOf(selector: string): string {
  const escaped = selector.replace(/[.[\]()]/g, "\\$&");

  return CSS.match(new RegExp(`(?:^|\\n)\\.ch ${escaped}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
}

describe("trình sửa kịch bản kiểu notebook: CSS (AC-4, AC-10)", () => {
  it("AC-10: cột chữ ≤88ch, Source Serif 17px, dãn dòng 1.6", () => {
    const rule = ruleOf(".ch-nb-block");

    expect(ruleOf(".ch-nb-text")).toMatch(/max-width:\s*88ch/);
    expect(rule).toMatch(/font-family:\s*var\(--font-ch-read\)/);
    expect(rule).toMatch(/font-size:\s*17px/);
    expect(rule).toMatch(/line-height:\s*1\.6/);
  });

  it("AC-10: khoảng cách giữa các khối không quá 12px", () => {
    const gap = ruleOf(".ch-nb-group").match(/gap:\s*(\d+)px/)?.[1] ?? "99";

    expect(Number(gap)).toBeLessThanOrEqual(12);
  });

  it("AC-10: mục lục hồi dính bên trái; khối cảnh báo có vạch đỏ ở lề", () => {
    expect(ruleOf(".ch-nb-toc")).toMatch(/position:\s*sticky/);
    expect(CSS).toMatch(/\.ch-nb-block\[data-warning="true"\][^{]*\{[^}]*box-shadow:\s*inset 3px 0 0 var\(--bad\)/);
  });

  it("AC-5: thanh Lưu và dựng lại dính đáy, nằm trên thanh tab điện thoại", () => {
    const rule = ruleOf(".ch-nb-bar");

    expect(rule).toMatch(/position:\s*sticky/);
    expect(rule).toMatch(/bottom:\s*var\(--tabbar-h\)/);
  });

  it("AC-4: ô sửa tự dãn, không thanh cuộn riêng, không hộp lồng hộp", () => {
    const rule = ruleOf(".ch-nb-field");

    expect(rule).toMatch(/overflow:\s*hidden/);
    expect(rule).toMatch(/resize:\s*none/);
    expect(rule).toMatch(/border:\s*0/);
  });

  it("AC-10: khung giữa của trình sửa không bị bó 720/760px để ≥1600px không còn mảng trống", () => {
    expect(ruleOf(".ch-nb-wrap")).toMatch(/width:\s*100%/);
  });

  it("AC-8: tên hồi dài không đẩy cuộn ngang ở 390px (cho co lại và xuống dòng)", () => {
    const rule = ruleOf(".ch-nb-act-head b");

    expect(rule).not.toMatch(/white-space:\s*nowrap/);
    expect(rule).toMatch(/min-width:\s*0/);
    expect(rule).toMatch(/overflow-wrap:\s*anywhere/);
    expect(ruleOf(".ch-nb-act-head")).toMatch(/min-width:\s*0/);
  });
});
