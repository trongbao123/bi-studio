import { builtinModules } from "node:module";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { collectImports } from "./client-import-graph";

/** Thư mục `src`. */
const SRC_DIR = fileURLToPath(new URL("../../../", import.meta.url));

/** Thư mục phía máy chủ, tính theo đường dẫn file đã giải (dùng dấu `/`). */
const SERVER_ONLY_PATHS = ["/src/db/", "/src/lib/prompts/store.ts"];

/** Gói chỉ chạy được phía máy chủ. */
const SERVER_ONLY_PACKAGES = ["server-only", "postgres", "pg"];

/**
 * Chuỗi import có phải mô-đun lõi Node (có hoặc không tiền tố `node:`).
 * @param specifier - chuỗi sau `from`
 * @returns true khi là mô-đun lõi
 */
function isNodeCore(specifier: string): boolean {
  const bare = specifier.replace(/^node:/u, "");
  const root = bare.split("/")[0];

  return builtinModules.includes(bare) || builtinModules.includes(root);
}

describe("form tạo truyện chạy trên trình duyệt", () => {
  const entry = fileURLToPath(new URL("./new-series-wizard.tsx", import.meta.url));
  const graph = collectImports(entry, SRC_DIR);

  it("mọi import nội bộ đều giải được", () => {
    expect(graph.unresolved).toEqual([]);
  });

  it("không nạp mô-đun phía máy chủ, kể cả gián tiếp", () => {
    const leakedFiles = [...graph.files].filter((file) => SERVER_ONLY_PATHS.some((part) => file.replaceAll("\\", "/").includes(part)));
    const leakedSpecifiers = [...graph.specifiers.keys()].filter((specifier) => isNodeCore(specifier) || SERVER_ONLY_PACKAGES.includes(specifier));

    expect(leakedFiles).toEqual([]);
    expect(leakedSpecifiers).toEqual([]);
  });
});
