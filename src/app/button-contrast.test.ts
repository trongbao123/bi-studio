import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** Độ sáng tương đối theo WCAG 2.x của một màu hex #rrggbb. */
function relativeLuminance(hex: string): number {
  const channels = [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16) / 255);
  const [red, green, blue] = channels.map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** Tỷ lệ tương phản WCAG giữa chữ trắng và nền `hex`. */
function contrastWithWhite(hex: string): number {
  return 1.05 / (relativeLuminance(hex) + 0.05);
}

const WCAG_AA_NORMAL_TEXT = 4.5;

describe("nút chính .btn-primary", () => {
  it("chữ trắng đạt WCAG AA (≥ 4.5:1) ở cả hai đầu dải màu nền", () => {
    const css = readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
    const rule = css.match(/\.btn-primary\s*\{[^}]*\}/)?.[0] ?? "";
    const stops = [...rule.matchAll(/(?:from|to)-\[(#[0-9a-fA-F]{6})\]/g)].map((match) => match[1]);
    expect(stops).toHaveLength(2);
    for (const stop of stops) expect(contrastWithWhite(stop)).toBeGreaterThanOrEqual(WCAG_AA_NORMAL_TEXT);
  });
});
