import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const readPipelineSource = (file: string) => readFile(new URL(`../${file}`, import.meta.url), "utf8");

describe("dấu chuyện có thật ở các chỗ ghi lại meta (AC-5)", () => {
  it("khâu dựng mang dấu sang bản lưu kho, youtube.txt và nguyên liệu chương", async () => {
    const source = await readPipelineSource("render.ts");

    expect(source).toContain("withTrueLifeMeta(keepsMeta, v.meta)");
    expect(source).toContain("withTrueLifeMeta(finalMeta, v.meta)");
    expect(source).toContain("withTrueLifeMeta(meta, o.priorMeta)");
  });

  it("làm lại SEO vẫn ghép nguồn", async () => {
    const source = await readPipelineSource("prompts.ts");

    expect(source).toContain("withTrueLifeMeta(refreshed, existing)");
  });
});
