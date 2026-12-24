import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const HOME_CSS = readFileSync(new URL("./_home/home.css", import.meta.url), "utf8");
const TOKEN_CSS = readFileSync(new URL("./ui-tokens.css", import.meta.url), "utf8");
const SHELL_CSS = readFileSync(new URL("./studio/shell.css", import.meta.url), "utf8");

/** Thư mục gốc của các trang trong app. */
const APP_DIR = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/u, "$1"));

/** CSS và nguồn của các màn đã đổi trong UI-POLISH. */
const POLISHED_CSS: Record<string, string> = {
  "xưởng video": "videos/[id]/workbench/workbench.css",
  "trang Truyện": "stories/stories.css",
  "trang chương": "chapters/[id]/chapter.css",
};

/** Thư mục chứa mã của các màn đã đổi, để soát select gốc và chữ Tailwind nhỏ. */
const POLISHED_DIRS = ["videos/[id]/workbench", "stories", "chapters/[id]", "_home"];

/**
 * Mọi file mã (không phải test) trong một thư mục app.
 * @param dir - thư mục tương đối so với app
 * @returns đường dẫn và nội dung
 */
function sourcesIn(dir: string): { file: string; text: string }[] {
  const base = path.join(APP_DIR, dir);

  return readdirSync(base)
    .filter((name) => /\.(tsx|css)$/u.test(name))
    .map((name) => ({ file: `${dir}/${name}`, text: readFileSync(path.join(base, name), "utf8") }));
}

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

describe("bố cục thẻ việc", () => {
  it("thẻ việc xếp thumbnail+nội dung trên, chân thẻ (điểm/hạn/nút) dưới toàn chiều ngang", () => {
    const rule = HOME_CSS.match(/\.ui-task \{([^}]*)\}/)?.[1] ?? "";
    expect(rule).toMatch(/grid-template-areas:\s*"tw main" "foot foot"/);
  });
});

describe("menu thu gọn vẫn báo cảnh báo", () => {
  it("cảnh báo của ô máy khi thu gọn hiện chấm đỏ chứ không bị ẩn", () => {
    const rule = SHELL_CSS.match(/data-collapsed=true\] \.ui-machine-alert \{([^}]*)\}/)?.[1] ?? "";
    expect(rule).not.toContain("display: none");
    expect(rule).toContain("font-size: 0");
  });
});

describe("cỡ chữ và điều khiển của các màn đã đổi (AC-8)", () => {
  it.each(Object.entries(POLISHED_CSS))("%s: không chữ nào nhỏ hơn 13,5px trong CSS", (_name, file) => {
    const css = readFileSync(path.join(APP_DIR, file), "utf8");

    expect(tooSmallSizes(css)).toEqual([]);
  });

  it("không dùng select gốc của trình duyệt ở các màn đã đổi", () => {
    const withSelect = POLISHED_DIRS.flatMap(sourcesIn).filter(({ text }) => /<select[\s>]/u.test(text)).map(({ file }) => file);

    expect(withSelect).toEqual([]);
  });

  it("không có cỡ chữ Tailwind text-[Npx] nhỏ hơn 13,5px ở các màn đã đổi", () => {
    const small = POLISHED_DIRS.flatMap(sourcesIn)
      .filter(({ file }) => file.endsWith(".tsx"))
      .filter(({ text }) => [...text.matchAll(/text-\[([\d.]+)px\]/gu)].some((match) => Number(match[1]) < 13.5))
      .map(({ file }) => file);

    expect(small).toEqual([]);
  });
});

describe("trang Video (UI-VIDEOS)", () => {
  it("AC-11: không chữ nào dưới 15px trong CSS của trang", () => {
    const css = readFileSync(path.join(APP_DIR, "videos/videos.css"), "utf8");
    const small = [...css.matchAll(/(?:font-size:\s*|--ui-t4:\s*)([\d.]+)px/g)].map((match) => Number(match[1])).filter((size) => size < 15);

    expect(css).toContain("--ui-t4: 15px");
    expect(small).toEqual([]);
  });

  it("AC-11: không select gốc, không dòng eslint-disable trong mã của trang", () => {
    const offenders = sourcesIn("videos").filter(({ text }) => /<select[\s>]|eslint-disable/u.test(text)).map(({ file }) => file);

    expect(offenders).toEqual([]);
  });
});
