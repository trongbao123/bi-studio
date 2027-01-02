import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

import { needsVoiceCast } from "../voice-cast";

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

describe("chuyện có thật chỉ một giọng kể", () => {
  const inventedStory = { isLife: true, hasRecording: false, isTrueLife: false };

  it("không chia vai cho chuyện có thật", () => {
    expect(needsVoiceCast({ ...inventedStory, isTrueLife: true })).toBe(false);
  });

  it("truyện chuyện đời khác vẫn chia vai như cũ", () => {
    expect(needsVoiceCast(inventedStory)).toBe(true);
  });

  it("bản thu của chủ kênh và kênh khác không chia vai", () => {
    expect(needsVoiceCast({ ...inventedStory, hasRecording: true })).toBe(false);
    expect(needsVoiceCast({ ...inventedStory, isLife: false })).toBe(false);
  });

  it("khâu dựng đưa dấu chuyện có thật vào quyết định chia vai", async () => {
    const source = await readPipelineSource("render.ts");

    expect(source).toContain("const isTrueLife = Boolean(v.meta?.trueLife);");
    expect(source).toContain("needsVoiceCast({ isLife: life, hasRecording, isTrueLife })");
  });
});
