import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** Nội dung layout gốc. */
const LAYOUT_SOURCE = readFileSync(new URL("./layout.tsx", import.meta.url), "utf8");

describe("layout gắn nền chùm sáng", () => {
  it("AC-19: AmbientBg dùng usePathname nên phải nằm trong Suspense, nếu không next build chặn mọi route", () => {
    expect(LAYOUT_SOURCE).toMatch(/<Suspense fallback=\{null\}>\s*<AmbientBg \/>\s*<\/Suspense>/);
  });
});
