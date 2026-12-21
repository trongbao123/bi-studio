import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import { collectImports } from "./client-import-graph";

/**
 * Dựng cây file tạm.
 * @param files - đường dẫn tương đối và nội dung
 * @returns thư mục gốc
 */
function makeTree(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "import-graph-"));
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(join(root, name, ".."), { recursive: true });
    writeFileSync(join(root, name), content);
  }

  return root;
}

describe("đồ thị import của form chạy trên trình duyệt", () => {
  it("thấy mô-đun nạp gián tiếp", () => {
    const root = makeTree({ "a.ts": 'import { b } from "./b";', "b.ts": 'import postgres from "postgres";' });

    expect([...collectImports(join(root, "a.ts"), root).specifiers.keys()]).toContain("postgres");
  });

  it("không đi xuyên file use server và bỏ import type", () => {
    const root = makeTree({
      "a.ts": 'import { act } from "./actions";\nimport type { T } from "./types";',
      "actions.ts": '"use server";\nimport postgres from "postgres";',
      "types.ts": 'import postgres from "postgres";',
    });

    expect([...collectImports(join(root, "a.ts"), root).specifiers.keys()]).not.toContain("postgres");
  });

  it("bắt import chỉ để chạy, import động và require", () => {
    const root = makeTree({ "a.ts": 'import "side-effect";\nconst lazy = import("dynamic-pkg");\nconst legacy = require("required-pkg");' });
    const found = [...collectImports(join(root, "a.ts"), root).specifiers.keys()];

    expect(found).toEqual(expect.arrayContaining(["side-effect", "dynamic-pkg", "required-pkg"]));
  });

  it("giải được đuôi .js/.mts và tên đã có đuôi", () => {
    const root = makeTree({
      "a.ts": 'import "./b.js";\nimport "./c.mjs";\nimport "./d.ts";\nimport "./e";',
      "b.ts": 'import "from-b";',
      "c.mts": 'import "from-c";',
      "d.ts": 'import "from-d";',
      "e.mts": 'import "from-e";',
    });
    const graph = collectImports(join(root, "a.ts"), root);

    expect([...graph.specifiers.keys()]).toEqual(expect.arrayContaining(["from-b", "from-c", "from-d", "from-e"]));
    expect(graph.unresolved).toEqual([]);
  });

  it("import nội bộ không giải được thì được báo lại, không lặng lẽ bỏ qua", () => {
    const root = makeTree({ "a.ts": 'import "./missing";\nimport "@/nowhere/x";' });
    const graph = collectImports(join(root, "a.ts"), root);

    expect(graph.unresolved).toEqual(["./missing", "@/nowhere/x"]);
  });

  it("trả đường dẫn file đã giải để chặn theo vị trí", () => {
    const root = makeTree({ "a.ts": 'import { x } from "@/db/index";', "db/index.ts": "export const x = 1;" });
    const graph = collectImports(join(root, "a.ts"), root);

    expect([...graph.files].some((file) => file.replaceAll("\\", "/").endsWith("/db/index.ts"))).toBe(true);
  });
});
