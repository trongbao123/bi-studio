import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SHELL_CSS = readFileSync(join(process.cwd(), "src/app/studio/shell.css"), "utf8");
const ruleOf = (selector: string) => {
  const start = SHELL_CSS.indexOf(`${selector} {`);
  const end = SHELL_CSS.indexOf("}", start);

  return start < 0 ? "" : SHELL_CSS.slice(start, end);
};

describe("menu trái mở rộng giữ chỉ báo mục con", () => {
  it("AC-9 [YC-2]: không rule nào xoá nền/vạch của mọi link menu, kể cả mục con không có data-active", () => {
    expect(ruleOf(".studio-shell-sidebar .workspace-menu a")).toBe("");
  });

  it("AC-9 [YC-2]: kiểu ô vuông chỉ áp mục cấp 1 (có data-active)", () => {
    const topLevel = ruleOf(".studio-shell-sidebar .workspace-menu a[data-active]");

    expect(topLevel).toContain("background: transparent");
    expect(topLevel).toContain("box-shadow: none");
  });
});
