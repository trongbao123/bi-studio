import { globSync, readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { clearPromptPack } from "@/lib/prompts/store";

/** Entry chạy trên Actions (đọc từ `.github/workflows`) có guard `argv[1]`, import không tự chạy job; thêm server action của Next. */
const ENTRY_MODULES = [
  "./daily",
  "./render",
  "./publish",
  "./life-short-backfill",
  "@/app/actions",
] as const;

/** Dòng cấp module gọi thẳng `promptText(`/`promptList(` (không nằm trong thân hàm). */
const TOP_LEVEL_PROMPT_CALL = /^(?:export\s+)?(?:const|let|var)\s+\w+[^=\n]*=\s*(?!.*=>)[^\n]*\b(?:promptText|promptList)\(/;

/** File nguồn production quét tĩnh. */
const SOURCE_GLOBS = ["src/**/*.ts", "src/**/*.tsx", "pipeline/**/*.ts", "scripts/**/*.ts", "scripts/**/*.mts"];

describe("import module khi chưa nạp kho prompt", () => {
  beforeAll(() => {
    clearPromptPack();
  });

  it.each(ENTRY_MODULES)("import %s không ném PromptPackError", async specifier => {
    const loaded = import(/* @vite-ignore */ specifier);

    await expect(loaded).resolves.toBeDefined();
  });

  it("không file production nào gọi promptText/promptList ở cấp module", () => {
    const files = SOURCE_GLOBS.flatMap(pattern => globSync(pattern)).filter(file => !/\.test\.|\.d\.ts/.test(file));
    const offenders = files.filter(file => readFileSync(file, "utf8").split("\n").some(line => TOP_LEVEL_PROMPT_CALL.test(line)));

    expect(offenders).toEqual([]);
  });
});
