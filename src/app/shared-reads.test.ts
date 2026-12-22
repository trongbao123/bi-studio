import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** Mọi file nguồn trong một thư mục (đệ quy). */
function sourcesOf(dir: URL): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const child = new URL(entry.name + (entry.isDirectory() ? "/" : ""), dir);

    return entry.isDirectory() ? sourcesOf(child) : [child.pathname];
  });
}

describe("khung chung không phụ thuộc thư mục trang", () => {
  it("src/components không import @/app/_home (đọc dùng chung nằm ở src/lib)", () => {
    const offenders = sourcesOf(new URL("../components/", import.meta.url))
      .filter((file) => /\.(ts|tsx)$/.test(file) && !file.endsWith(".test.ts"))
      .filter((file) => readFileSync(file.replace(/^\/([A-Za-z]:)/, "$1"), "utf8").includes("@/app/_home"));

    expect(offenders).toEqual([]);
  });
});
