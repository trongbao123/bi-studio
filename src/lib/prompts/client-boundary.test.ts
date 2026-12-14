import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { productionSourceFiles } from "../../../tests/fixtures/source-files";

/** Gốc repo. */
const ROOT = process.cwd();

/** File kho prompt (kéo theo DB postgres) không được vào bundle client. */
const STORE_FILE = path.join(ROOT, "src/lib/prompts/store.ts");

/** Import tĩnh giá trị (bỏ `import type`) và import động. */
const IMPORT_PATTERN = /(?:^|\n)\s*(?:import(?!\s+type\b)[^"';]*?from\s+|import\s*\(\s*|export\s+[^"';]*?from\s+)["']([^"']+)["']/g;

/** Phần mở rộng thử khi phân giải đường import. */
const CANDIDATE_SUFFIXES = [".ts", ".tsx", "/index.ts", "/index.tsx"] as const;

/** Đường import tương đối/alias `@/` thành file thật; module ngoài thì null. */
function resolveImport(from: string, specifier: string): string | null {
  const base = specifier.startsWith("@/") ? path.join(ROOT, "src", specifier.slice(2)) : specifier.startsWith(".") ? path.resolve(path.dirname(from), specifier) : null;
  if (!base) return null;

  const hit = CANDIDATE_SUFFIXES.map(suffix => `${base}${suffix}`).find(candidate => existsSync(candidate));

  return hit ?? null;
}

/** Các file nội bộ mà `file` import (giá trị). */
function importsOf(file: string): string[] {
  const source = readFileSync(file, "utf8");
  const specifiers = [...source.matchAll(IMPORT_PATTERN)].map(match => match[1]);

  return specifiers.map(specifier => resolveImport(file, specifier)).filter((target): target is string => target !== null);
}

/** Module `"use server"`: client chỉ nhận tham chiếu action, phần thân không vào bundle client. */
function isServerActionModule(file: string): boolean {
  return /^\s*["']use server["']/.test(readFileSync(file, "utf8"));
}

/** File có đường import giá trị tới kho prompt. */
function reachesStore(file: string, seen: Set<string>): boolean {
  if (file === STORE_FILE) return true;
  if (seen.has(file) || isServerActionModule(file)) return false;

  seen.add(file);

  return importsOf(file).some(target => reachesStore(target, seen));
}

describe("ranh giới client/server của kho prompt", () => {
  it("không component 'use client' nào import (gián tiếp) kho prompt/DB", () => {
    const clientFiles = productionSourceFiles()
      .filter(file => file.startsWith("src"))
      .map(file => path.join(ROOT, file))
      .filter(file => /^\s*["']use client["']/.test(readFileSync(file, "utf8")));
    const offenders = clientFiles.filter(file => reachesStore(file, new Set())).map(file => path.relative(ROOT, file));

    expect(offenders).toEqual([]);
  });
});
