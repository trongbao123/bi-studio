import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SOURCE_ROOT = join(process.cwd(), "src");
const SHELL_CSS = join(SOURCE_ROOT, "app", "studio", "shell.css");
const PAGE_FRAME_CLASSES = ["page-wrap", "page-wrap-reading", "reading-measure"];
const SELF_CENTERED_WIDTH_CAP = /mx-auto w-full (?:min-w-0 )?max-w-\d?xl\b/;

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx$/.test(entry.name) ? [path] : [];
  });
}

describe("khung trang dùng chung", () => {
  it("mọi trang lấy bề rộng từ .page-wrap, không tự đặt max-w-*xl (UI-WIDE)", () => {
    const offenders = sourceFiles(SOURCE_ROOT).filter((file) => SELF_CENTERED_WIDTH_CAP.test(readFileSync(file, "utf8")));
    expect(offenders).toEqual([]);
  });

  it("shell.css định nghĩa đủ lớp khung trang", () => {
    const css = readFileSync(SHELL_CSS, "utf8");
    for (const frameClass of PAGE_FRAME_CLASSES) expect(css).toContain(`.${frameClass} {`);
  });
});
