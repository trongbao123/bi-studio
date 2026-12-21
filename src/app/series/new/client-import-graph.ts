import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

/** Câu import tĩnh trong một file. */
const IMPORT_RE = /^(?:import|export)\s[^"']*?from\s+["']([^"']+)["']/gmu;

/** File `"use server"`: trình duyệt chỉ nhận tham chiếu action, không bundle mã bên trong nên không đi tiếp. */
const USE_SERVER_RE = /^\s*["']use server["']/u;

/** Đuôi file thử khi giải đường dẫn import. */
const EXTENSIONS = [".ts", ".tsx", "/index.ts", "/index.tsx"];

/** Tiền tố alias `@/` của `src`. */
const ALIAS_PREFIX = "@/";

/** Một file chờ duyệt kèm đường import tới nó. */
interface PendingFile {
  /** Đường dẫn tuyệt đối. */
  file: string;
  /** Chuỗi import từ file gốc tới file này. */
  trail: string;
}

/**
 * Đường dẫn file thật của một import nội bộ.
 * @param specifier - chuỗi sau `from`
 * @param fromFile - file chứa import
 * @param srcDir - thư mục gốc của alias `@/`
 * @returns đường dẫn tuyệt đối, null khi là gói ngoài hoặc không tìm thấy
 */
function resolveLocal(specifier: string, fromFile: string, srcDir: string): string | null {
  const isAlias = specifier.startsWith(ALIAS_PREFIX);
  const base = isAlias ? resolve(srcDir, specifier.slice(ALIAS_PREFIX.length)) : resolve(dirname(fromFile), specifier);

  if (!isAlias && !specifier.startsWith(".")) {
    return null;
  }

  const candidates = EXTENSIONS.map((extension) => base + extension);
  const found = candidates.find((candidate) => existsSync(candidate));

  return found ?? null;
}

/**
 * Mọi mô-đun file nạp trực tiếp hoặc gián tiếp qua import tĩnh; bỏ `import type` và không đi vào file "use server".
 * @param entry - file gốc
 * @param srcDir - thư mục gốc của alias `@/`
 * @returns map chuỗi import → đường import tới nó
 */
export function collectImports(entry: string, srcDir: string): Map<string, string> {
  const seen = new Map<string, string>();
  const queue: PendingFile[] = [{ file: entry, trail: entry }];
  const visited = new Set<string>();

  for (let pending = queue.shift(); pending; pending = queue.shift()) {
    if (visited.has(pending.file)) {
      continue;
    }

    visited.add(pending.file);
    const source = readFileSync(pending.file, "utf-8");
    if (pending.file !== entry && USE_SERVER_RE.test(source)) {
      continue;
    }

    for (const match of source.matchAll(IMPORT_RE)) {
      if (match[0].startsWith("import type")) {
        continue;
      }

      const specifier = match[1];
      const trail = `${pending.trail} -> ${specifier}`;
      seen.set(specifier, trail);

      const local = resolveLocal(specifier, pending.file, srcDir);
      if (local) {
        queue.push({ file: local, trail });
      }
    }
  }

  return seen;
}
