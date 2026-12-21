import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** Thư mục xưởng. */
const WORKBENCH_DIR = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/u, "$1"));

/** Mọi file nguồn (không phải test) trong `workbench/`. */
function workbenchSources(): { name: string; text: string }[] {
  return readdirSync(WORKBENCH_DIR)
    .filter((name) => /\.(ts|tsx)$/u.test(name) && !name.endsWith(".test.ts"))
    .map((name) => ({ name, text: readFileSync(path.join(WORKBENCH_DIR, name), "utf8") }));
}

/** Các module `"use server"` mà BR-W2 cho phép xưởng gọi (trực tiếp hoặc qua owner-actions). */
const ALLOWED_ACTION_MODULES = ["../edit/actions", "../edit/export-action", "../edit/publish-action", "@/app/actions", "@/app/studio/actions", "../owner-actions"];

describe("xưởng chỉ gọi action trong BR-W2", () => {
  it("AC-20 import module action của workbench/** nằm trong danh sách cho phép", () => {
    const imported = workbenchSources().flatMap(({ text }) => [...text.matchAll(/from "([^"]*(?:actions?|export-action|publish-action)[^"]*)"/gu)].map((match) => match[1]));
    const unknown = imported.filter((specifier) => !ALLOWED_ACTION_MODULES.includes(specifier) && !/use-workbench-actions|primary-handler|status-strip|workbench-actions/u.test(specifier));

    expect(unknown).toEqual([]);
  });

  it("AC-20 không thêm file server action mới trong workbench/**", () => {
    const useServer = workbenchSources().filter(({ text }) => /^\s*["']use server["']/u.test(text)).map(({ name }) => name);

    expect(useServer).toEqual([]);
  });

  it("AC-21 không có nút Chạy, chi phí hay chạy lại từng cảnh (đợt 2–3)", () => {
    const offenders = workbenchSources().filter(({ text }) => /chạy lại cảnh|>\s*Chạy\s*</iu.test(text)).map(({ name }) => name);

    expect(offenders).toEqual([]);
  });
});
