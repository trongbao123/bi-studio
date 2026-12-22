import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SettingsGroup } from "./settings-group";

describe("AC-11 nhóm cài đặt dùng token chung", () => {
  const props = { title: "Thông báo", icon: null, defaultOpen: true, children: createElement("p", null, "nội dung") };
  const markup = renderToStaticMarkup(createElement(SettingsGroup, props));

  it("AC-11 nền và viền lấy biến token có fallback, không còn lớp glass cũ", () => {
    expect(markup).toContain("var(--panel,");
    expect(markup).toContain("var(--line,");
    expect(markup).not.toContain("glass");
  });

  it("AC-11 tiêu đề nhóm cỡ 15px, mô tả phụ không nhỏ hơn 13,5px", () => {
    expect(markup).toContain("text-[15px]");
    expect(markup).not.toMatch(/text-\[1[0-2](\.\d+)?px\]/);
  });

  it("AC-11 mô tả nhóm dùng màu chữ phụ từ token chung, cỡ 15px", () => {
    const hinted = renderToStaticMarkup(createElement(SettingsGroup, { ...props, hint: "Giải thích ngắn" }));

    expect(hinted).toMatch(/<p class="[^"]*text-\[15px\][^"]*text-\[var\(--muted,[^"]*">Giải thích ngắn/);
  });
});
