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

    expect([...collectImports(join(root, "a.ts"), root).keys()]).toContain("postgres");
  });

  it("không đi xuyên file use server và bỏ import type", () => {
    const root = makeTree({
      "a.ts": 'import { act } from "./actions";\nimport type { T } from "./types";',
      "actions.ts": '"use server";\nimport postgres from "postgres";',
      "types.ts": 'import postgres from "postgres";',
    });

    expect([...collectImports(join(root, "a.ts"), root).keys()]).not.toContain("postgres");
  });
});
