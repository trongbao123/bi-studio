import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** Nội dung file token của trang Hôm nay. */
const TOKEN_CSS = readFileSync(new URL("./ui-tokens.css", import.meta.url), "utf8");

/** Nội dung layout gốc. */
const LAYOUT_SOURCE = readFileSync(new URL("./layout.tsx", import.meta.url), "utf8");

/** Nội dung globals.css, không được đổi nghĩa token xưởng. */
const GLOBALS_CSS = readFileSync(new URL("./globals.css", import.meta.url), "utf8");

describe("ui-tokens.css", () => {
  it("AC-21: khai báo token --ui-* và màu hai kênh --ch-a/--ch-b", () => {
    expect(TOKEN_CSS).toContain("--ui-bg:");
    expect(TOKEN_CSS).toContain("--ui-panel:");
    expect(TOKEN_CSS).toContain("--ui-t1:");
    expect(TOKEN_CSS).toContain("--ch-a:");
    expect(TOKEN_CSS).toContain("--ch-b:");
  });

  it("AC-21: layout.tsx nạp ui-tokens.css", () => {
    expect(LAYOUT_SOURCE).toContain('import "./ui-tokens.css"');
  });

  it("AC-21: không đụng token xưởng --wb-* trong ui-tokens.css và globals.css không khai --ui-*", () => {
    expect(TOKEN_CSS).not.toContain("--wb-");
    expect(GLOBALS_CSS).not.toContain("--ui-");
  });
});
