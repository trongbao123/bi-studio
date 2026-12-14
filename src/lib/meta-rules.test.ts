import { describe, expect, it } from "vitest";
import { StoryPromptKey } from "@/lib/prompts/enums/StoryPromptKey.enum";
import { coldOpenRule, hookTitleRule, noNameRule, thumbTextRule } from "./meta-rules";

describe("luật meta đọc từ kho (PROMPTS-PRIVATE AC-1, AC-6)", () => {
  it("mỗi luật là một khoá meta riêng", () => {
    expect(noNameRule()).toBe(`[${StoryPromptKey.MetaNoNameRule}]`);
    expect(hookTitleRule()).toBe(`[${StoryPromptKey.MetaHookTitleRule}]`);
    expect(coldOpenRule()).toBe(`[${StoryPromptKey.MetaColdOpenRule}]`);
    expect(thumbTextRule()).toBe(`[${StoryPromptKey.MetaThumbTextRule}]`);
  });
});
