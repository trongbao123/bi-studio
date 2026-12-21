import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

/** Câu import hoặc export tĩnh có `from`, nhóm 1 là chuỗi import. */
const STATIC_FROM_RE = /^(?:import|export)\s[^"']*?from\s+["']([^"']+)["']/gmu;

/** Import chỉ để chạy: `import "x"`. */
const SIDE_EFFECT_RE = /^import\s+["']([^"']+)["']/gmu;

/** Import động `import("x")` và `require("x")`. */
const CALL_RE = /\b(?:import|require)\s*\(\s*["']([^"']+)["']\s*\)/gu;

/** Import chỉ lấy kiểu, bị xoá khi build. */
const TYPE_ONLY_RE = /^(?:import|export)\s+type\b/u;

/** File `"use server"`: trình duyệt chỉ nhận tham chiếu action, không bundle mã bên trong nên không đi tiếp. */
const USE_SERVER_RE = /^\s*["']use server["']/u;

/** Đuôi thử thêm sau chuỗi import chưa có đuôi. */
const APPEND_EXTENSIONS = [".ts", ".tsx", ".mts", ".js", ".mjs", "/index.ts", "/index.tsx"];

/** Đuôi JS trong chuỗi import được đọc là file nguồn TS cùng tên. */
const JS_TO_SOURCE: Record<string, string[]> = { ".js": [".ts", ".tsx"], ".mjs": [".mts"], ".jsx": [".tsx"] };

/** Tiền tố alias `@/` của `src`. */
const ALIAS_PREFIX = "@/";

/** Kết quả duyệt đồ thị import. */
export interface ImportGraph {
  /** Chuỗi import → đường import từ file gốc tới nó. */
  specifiers: Map<string, string>;
  /** Mọi file nội bộ đã giải và đã duyệt. */
  files: Set<string>;
  /** Import nội bộ (tương đối hoặc `@/`) không giải được thành file. */
  unresolved: string[];
}

/** Một file chờ duyệt kèm đường import tới nó. */
interface PendingFile {
  /** Đường dẫn tuyệt đối. */
  file: string;
  /** Chuỗi import từ file gốc tới file này. */
  trail: string;
}

/**
 * Import có phải đường dẫn nội bộ (tương đối hoặc alias).
 * @param specifier - chuỗi import
 * @returns true khi là nội bộ
 */
function isInternal(specifier: string): boolean {
  return specifier.startsWith(".") || specifier.startsWith(ALIAS_PREFIX);
}

/**
 * Đường dẫn file thật của một import nội bộ.
 * @param specifier - chuỗi import nội bộ
 * @param fromFile - file chứa import
 * @param srcDir - thư mục gốc của alias `@/`
 * @returns đường dẫn tuyệt đối, null khi không tìm thấy
 */
function resolveLocal(specifier: string, fromFile: string, srcDir: string): string | null {
  const isAlias = specifier.startsWith(ALIAS_PREFIX);
  const base = isAlias ? resolve(srcDir, specifier.slice(ALIAS_PREFIX.length)) : resolve(dirname(fromFile), specifier);
  const jsExtension = Object.keys(JS_TO_SOURCE).find((extension) => base.endsWith(extension));
  const stem = jsExtension ? base.slice(0, -jsExtension.length) : base;
  const sourceCandidates = jsExtension ? JS_TO_SOURCE[jsExtension].map((extension) => stem + extension) : [];
  const appended = APPEND_EXTENSIONS.map((extension) => base + extension);
  const candidates = [base, ...sourceCandidates, ...appended];
  const found = candidates.find((candidate) => existsSync(candidate) && !isDirectory(candidate));

  return found ?? null;
}

/**
 * Đường dẫn có phải thư mục không (để `./x` không khớp thư mục x).
 * @param path - đường dẫn
 * @returns true khi là thư mục
 */
function isDirectory(path: string): boolean {
  return !/\.[a-z]+$/u.test(path);
}

/**
 * Mọi chuỗi import tĩnh, động và require của một file, bỏ `import type`.
 * @param source - nội dung file
 * @returns danh sách chuỗi import
 */
function specifiersOf(source: string): string[] {
  const staticMatches = [...source.matchAll(STATIC_FROM_RE)].filter((match) => !TYPE_ONLY_RE.test(match[0])).map((match) => match[1]);
  const sideEffects = [...source.matchAll(SIDE_EFFECT_RE)].map((match) => match[1]);
  const calls = [...source.matchAll(CALL_RE)].map((match) => match[1]);

  return [...staticMatches, ...sideEffects, ...calls];
}

/**
 * Duyệt mọi mô-đun file nạp trực tiếp hoặc gián tiếp; không đi vào file "use server".
 * @param entry - file gốc
 * @param srcDir - thư mục gốc của alias `@/`
 * @returns chuỗi import, file đã duyệt và import nội bộ không giải được
 */
export function collectImports(entry: string, srcDir: string): ImportGraph {
  const graph: ImportGraph = { specifiers: new Map(), files: new Set(), unresolved: [] };
  const queue: PendingFile[] = [{ file: entry, trail: entry }];

  for (let pending = queue.shift(); pending; pending = queue.shift()) {
    if (graph.files.has(pending.file)) {
      continue;
    }

    graph.files.add(pending.file);
    const source = readFileSync(pending.file, "utf-8");
    if (pending.file !== entry && USE_SERVER_RE.test(source)) {
      continue;
    }

    for (const specifier of specifiersOf(source)) {
      const trail = `${pending.trail} -> ${specifier}`;
      graph.specifiers.set(specifier, trail);
      if (!isInternal(specifier)) {
        continue;
      }

      const local = resolveLocal(specifier, pending.file, srcDir);
      if (local) {
        queue.push({ file: local, trail });
      } else if (!graph.unresolved.includes(specifier)) {
        graph.unresolved.push(specifier);
      }
    }
  }

  return graph;
}
