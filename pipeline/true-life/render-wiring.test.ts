import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const readPipelineSource = (file: string) => readFile(new URL(`../${file}`, import.meta.url), "utf8");

/** render.ts gọi phép giữ dấu giữa các khâu ffmpeg và DB nên chỉ dò được chỗ nối; prompts.ts có test hành vi ở life-meta.test.ts. */
describe("dấu chuyện có thật ở các chỗ ghi lại meta (AC-5)", () => {
  it("khâu dựng mang dấu sang bản lưu kho, youtube.txt và nguyên liệu chương", async () => {
    const source = await readPipelineSource("render.ts");

    expect(source).toContain("carryTrueLifeMeta({ meta: keepsMeta, priorMeta: v.meta })");
    expect(source).toContain("carryTrueLifeMeta({ meta: finalMeta, priorMeta: v.meta })");
    expect(source).toContain("carryTrueLifeMeta({ meta, priorMeta: o.priorMeta })");
  });
});
