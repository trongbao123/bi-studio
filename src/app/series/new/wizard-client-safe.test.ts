import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/** Thư mục `src`. */
const SRC_DIR = fileURLToPath(new URL("../../../", import.meta.url));

/** Mô-đun phía máy chủ không được lọt vào bundle trình duyệt. */
const SERVER_ONLY_MODULES = ["@/db", "@/lib/prompts/store", "@/lib/story/life", "@/lib/story/history", "postgres", "node:fs", "node:child_process"];

/** Câu import tĩnh trong một file. */
const IMPORT_RE = /^(?:import|export)\s[^"']*?from\s+["']([^"']+)["']/gmu;

/** File `"use server"`: trình duyệt chỉ nhận tham chiếu action, không bundle mã bên trong nên không đi tiếp. */
const USE_SERVER_RE = /^\s*["']use server["']/u;

/** Đuôi file thử khi giải đường dẫn import. */
const EXTENSIONS = [".ts", ".tsx", "/index.ts", "/index.tsx"];

/**
 * Đường dẫn file thật của một import nội bộ.
 * @param specifier - chuỗi sau `from`
 * @param fromFile - file chứa import
 * @returns đường dẫn tuyệt đối, null khi là gói ngoài
 */
function resolveLocal(specifier: string, fromFile: string): string | null {
  const base = specifier.startsWith("@/") ? resolve(SRC_DIR, specifier.slice(2)) : specifier.startsWith(".") ? resolve(dirname(fromFile), specifier) : null;
  if (base === null) {
    return null;
  }

  return EXTENSIONS.map((extension) => base + extension).find((candidate) => existsSync(candidate)) ?? null;
}

/**
 * Mọi mô-đun mà file nạp trực tiếp hoặc gián tiếp (chỉ đi qua import tĩnh, bỏ qua `import type`).
 * @param entry - file gốc
 * @returns tập chuỗi import đã gặp và đường import tới nó
 */
function collectImports(entry: string): Map<string, string> {
  const seen = new Map<string, string>();
  const queue: { file: string; trail: string }[] = [{ file: entry, trail: entry }];
  const visited = new Set<string>();
  while (queue.length > 0) {
    const { file, trail } = queue.shift() as { file: string; trail: string };
    if (visited.has(file)) {
      continue;
    }
    visited.add(file);
    const source = readFileSync(file, "utf-8");
    if (USE_SERVER_RE.test(source)) {
      continue;
    }
    for (const match of source.matchAll(IMPORT_RE)) {
      const statement = match[0];
      if (statement.startsWith("import type")) {
        continue;
      }
      const specifier = match[1];
      seen.set(specifier, `${trail} -> ${specifier}`);
      const local = resolveLocal(specifier, file);
      if (local) {
        queue.push({ file: local, trail: `${trail} -> ${specifier}` });
      }
    }
  }

  return seen;
}

describe("form tạo truyện chạy trên trình duyệt", () => {
  it("không nạp mô-đun phía máy chủ, kể cả gián tiếp", () => {
    const entry = fileURLToPath(new URL("./new-series-wizard.tsx", import.meta.url));
    const imports = collectImports(entry);
    const leaks = SERVER_ONLY_MODULES.filter((moduleName) => imports.has(moduleName)).map((moduleName) => imports.get(moduleName));

    expect(leaks).toEqual([]);
  });
});
