import { readdirSync } from "node:fs";
import path from "node:path";

/** Thư mục chứa code production của repo. */
const SOURCE_DIRS = ["src", "pipeline", "scripts"] as const;

/** Đuôi file code TypeScript. */
const CODE_EXTENSION = /\.(?:ts|tsx|mts)$/;

/** File test hoặc khai báo kiểu, không phải code production. */
const NON_PRODUCTION = /\.test\.|\.d\.ts$/;

/** Đường dẫn tương đối (từ gốc repo) của mọi file code production trong `src`, `pipeline`, `scripts`. */
export function productionSourceFiles(): string[] {
  const files = SOURCE_DIRS.flatMap(dir => readdirSync(dir, { recursive: true, encoding: "utf8" }).map(name => path.join(dir, name)));

  return files.filter(file => CODE_EXTENSION.test(file) && !NON_PRODUCTION.test(file));
}
