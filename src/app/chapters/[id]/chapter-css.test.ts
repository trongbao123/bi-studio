import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

/** Cỡ chữ phụ nhỏ nhất của trang chương, pixel (UI-WIDE: chữ chính ≥15, phụ ≥13,5). */
const MIN_FONT_PX = 13.5;

it("AC-16 mọi font-size và font shorthand trong chapter.css từ 13,5px trở lên", () => {
  const css = readFileSync(join(process.cwd(), "src", "app", "chapters", "[id]", "chapter.css"), "utf8");
  const sizes = [...css.matchAll(/font(?:-size)?:\s*[^;{}]*?(\d+(?:\.\d+)?)px/g)].map((match) => ({ declaration: match[0], size: Number(match[1]) }));
  expect(sizes.length).toBeGreaterThan(10);
  expect(sizes.filter((entry) => entry.size < MIN_FONT_PX)).toEqual([]);
});
