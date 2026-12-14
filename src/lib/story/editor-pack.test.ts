import { afterEach, describe, expect, it } from "vitest";
import { StoryPromptKey } from "@/lib/prompts/enums/StoryPromptKey.enum";
import { PromptPackError } from "@/lib/prompts/errors";
import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import { critiqueScriptPrompt, reviseScriptPrompt, rewriteOpeningPrompt } from "./editor";

/** Cặp system + prompt nền của test. */
const BASE_PAIR = { system: "SYS", prompt: "PROMPT" };

afterEach(() => {
  installPromptPack(buildFixturePack());
});

/** Pack fixture bỏ đi một khoá, dùng để kiểm pack thiếu khoá. */
function packWithout(key: StoryPromptKey) {
  const entries = Object.entries(buildFixturePack());
  const kept = entries.filter(([name]) => name !== key);

  return Object.fromEntries(kept);
}

describe("prompt Critic và Script Editor đọc từ kho (PROMPTS-PRIVATE AC-1, AC-3, AC-6)", () => {
  it("Critic: system theo kênh, prompt gồm luật đánh số và đoạn đánh số", () => {
    const p = critiqueScriptPrompt({ channel: "lich-su", rules: ["luật a", "luật b"] }, ["đoạn x", "đoạn y"]);
    expect(p.system).toBe(`[${StoryPromptKey.StoryCriticSystem}] lich-su`);
    expect(p.prompt).toBe(`[${StoryPromptKey.StoryCriticPrompt}] 0. luật a\n1. luật b [0] đoạn x\n\n[1] đoạn y`);
  });

  it("Script Editor: system theo kênh, prompt gồm đoạn bị chê kèm góp ý và số đoạn", () => {
    const flagged = [{ para: 1, text: "đoạn y", issues: [{ para: 1, kind: "hook" as const, note: "yếu" }] }];
    const p = reviseScriptPrompt("lich-su", flagged);
    expect(p.system).toBe(`[${StoryPromptKey.StoryReviseSystem}] lich-su`);
    expect(p.prompt).toBe(`[${StoryPromptKey.StoryRevisePrompt}]  [1] đoạn y\nGóp ý: (hook) yếu 1`);
  });

  it("chuyện đời: prompt sửa đoạn có thêm khối chuẩn văn phong dựng từ khoá riêng", () => {
    const p = reviseScriptPrompt("chuyen-doi", []);
    expect(p.prompt).toContain(`[${StoryPromptKey.StoryReviseStyleBlock}] `);
  });

  it("viết lại mở đầu có văn phong: system dựng từ khoá rewrite_system với system nền và chuẩn văn phong", () => {
    const check = { rules: ["luật a"], editor: "vai", revisionStyle: "chuẩn thử" };
    const p = rewriteOpeningPrompt(BASE_PAIR, "mở đầu", [0], check);
    expect(p.system).toBe(`[${StoryPromptKey.StoryRewriteSystem}] SYS chuẩn thử`);
  });

  it("pack thiếu khoá rewrite_system bị chặn ngay lúc cài (AC-2)", () => {
    const pack = packWithout(StoryPromptKey.StoryRewriteSystem);
    expect(() => installPromptPack(pack)).toThrow(PromptPackError);
  });
});
