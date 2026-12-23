import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { ESLint } from "eslint";
import { expect, it } from "vitest";

const SOURCE_FOLDERS = ["pipeline", "src"];
const DIRECTIVE = /^\s*(?:\/\/|\/\*|\{\/\*)\s*eslint-disable(?:-next-line|-line)?\s+([^*\n]*)/gmu;

function sourceFiles(): string[] {
  return SOURCE_FOLDERS.flatMap((folder) => {
    const entries = readdirSync(folder, { recursive: true, encoding: "utf8" });

    return entries.filter((entry) => /\.tsx?$/u.test(entry)).map((entry) => path.join(folder, entry));
  });
}

function pluginsNamedIn(file: string): string[] {
  const directives = [...readFileSync(file, "utf8").matchAll(DIRECTIVE)];
  const rules = directives.flatMap(([, list]) => list.split(/\s--\s/u)[0].split(",").map((rule) => rule.trim()));

  return rules.filter((rule) => rule.includes("/")).map((rule) => rule.slice(0, rule.lastIndexOf("/")));
}

it("mọi dòng miễn luật trỏ tới plugin ESLint mà repo có nạp", async () => {
  const config = await new ESLint().calculateConfigForFile("src/app/page.tsx") as { plugins: Record<string, unknown> | string[] };
  const names = Array.isArray(config.plugins) ? config.plugins.map((plugin) => plugin.split(":")[0].replace(/@\d.*$/u, "")) : Object.keys(config.plugins);
  const loaded = new Set(names);
  const unknown = sourceFiles().flatMap((file) => pluginsNamedIn(file).filter((plugin) => !loaded.has(plugin)).map((plugin) => `${file}: ${plugin}`));

  expect(unknown).toEqual([]);
}, 30_000);
