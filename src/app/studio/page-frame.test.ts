import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SOURCE_ROOT = join(process.cwd(), "src");
const SHELL_CSS = join(SOURCE_ROOT, "app", "studio", "shell.css");
const PAGE_FRAME_CLASSES = ["page-wrap", "page-wrap-reading", "reading-measure"];
const PX_PER_REM = 16;
const MIN_PAGE_FRAME_PX = 768;
const TAILWIND_WIDTH_PX: Record<string, number> = { "3xl": 768, "4xl": 896, "5xl": 1024, "6xl": 1152, "7xl": 1280 };
const MAX_WIDTH_TOKEN = /(?<![\w-])max-w-(?:(\dxl)|\[(\d+(?:\.\d+)?)(px|rem)\])(?![\w%-])/g;

/** Thanh nổi cố định đáy không phải khung trang nên được tự đặt bề rộng; phải ghi lý do. */
const FLOATING_BAR_EXCEPTIONS: Record<string, string> = {
  "src/components/ai-routing-editor.tsx": "thanh lưu cấu hình nổi, hẹp như hộp thoại",
  "src/app/chapters/[id]/page.tsx": "thanh duyệt chương nổi, khớp khung đọc 52rem",
};

/** Mỗi lưới phải có số cột 2xl không vượt số thẻ thật của nó (tránh cột trống bên phải). */
const GRID_COLUMN_CAPS: { file: string; forbidden: string; reason: string }[] = [
  { file: "src/app/studio/analytics/page.tsx", forbidden: "2xl:grid-cols-3", reason: "chỉ có tối đa 2 thẻ" },
  { file: "src/app/studio/monitor/page.tsx", forbidden: "2xl:grid-cols-4", reason: "chỉ có 3 khối" },
  { file: "src/components/crew/role-profile.tsx", forbidden: "2xl:grid-cols-6", reason: "chỉ có 4 chỉ số" },
  { file: "src/app/page.tsx", forbidden: "lg:grid-cols-3", reason: "4 thẻ duyệt phải xếp 2 hoặc 4 cột, không 3" },
];

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx$/.test(entry.name) ? [path] : [];
  });
}

function widthCapsInPixels(text: string): number[] {
  return [...text.matchAll(MAX_WIDTH_TOKEN)].map(([, tailwind, amount, unit]) => {
    if (tailwind) return TAILWIND_WIDTH_PX[tailwind] ?? 0;
    return Number(amount) * (unit === "rem" ? PX_PER_REM : 1);
  });
}

function relativePath(file: string): string {
  return relative(process.cwd(), file).replaceAll("\\", "/");
}

describe("khung trang dùng chung", () => {
  it("mọi trang lấy bề rộng từ .page-wrap, không tự đặt max-w rộng bất kể thứ tự class (UI-WIDE)", () => {
    const offenders = sourceFiles(SOURCE_ROOT)
      .filter((file) => !(relativePath(file) in FLOATING_BAR_EXCEPTIONS))
      .filter((file) => widthCapsInPixels(readFileSync(file, "utf8")).some((width) => width >= MIN_PAGE_FRAME_PX))
      .map(relativePath);
    expect(offenders).toEqual([]);
  });

  it("shell.css định nghĩa đủ lớp khung trang", () => {
    const css = readFileSync(SHELL_CSS, "utf8");
    for (const frameClass of PAGE_FRAME_CLASSES) expect(css).toContain(`.${frameClass} {`);
  });

  it.each(GRID_COLUMN_CAPS)("lưới $file không dư cột: $reason", ({ file, forbidden }) => {
    expect(readFileSync(join(process.cwd(), file), "utf8")).not.toContain(forbidden);
  });
});
