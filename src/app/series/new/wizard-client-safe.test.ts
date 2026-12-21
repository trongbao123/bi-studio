import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { collectImports } from "./client-import-graph";

/** Thư mục `src`. */
const SRC_DIR = fileURLToPath(new URL("../../../", import.meta.url));

/** Mô-đun phía máy chủ không được lọt vào bundle trình duyệt. */
const SERVER_ONLY_MODULES = ["@/db", "@/lib/prompts/store", "@/lib/story/life", "@/lib/story/history", "postgres", "node:fs", "node:child_process"];

describe("form tạo truyện chạy trên trình duyệt", () => {
  it("không nạp mô-đun phía máy chủ, kể cả gián tiếp", () => {
    const entry = fileURLToPath(new URL("./new-series-wizard.tsx", import.meta.url));
    const imports = collectImports(entry, SRC_DIR);
    const leaks = SERVER_ONLY_MODULES.filter((moduleName) => imports.has(moduleName)).map((moduleName) => imports.get(moduleName));

    expect(leaks).toEqual([]);
  });
});
