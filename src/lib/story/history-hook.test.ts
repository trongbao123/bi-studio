import { describe, expect, it } from "vitest";
import { StoryPromptKey } from "@/lib/prompts/enums/StoryPromptKey.enum";
import { reviewPrompt, xianxiaOpeningCheck } from "./editor";
import { historyOpeningCheck, historyOpeningRules, historyWriterSystem } from "./history";
import { lifeOpeningCheck } from "./life";
import { openingCheckFor } from "./service";

describe("chấm mở đầu theo thể loại", () => {
  it("lịch sử / chuyện đời / tu tiên mỗi thể loại một bộ luật", () => {
    expect(openingCheckFor({ genre: "Lịch sử" }, true)).toEqual(historyOpeningCheck());
    expect(openingCheckFor({ genre: "Chuyện đời" }, false)).toEqual(lifeOpeningCheck());
    expect(openingCheckFor({ genre: "Tiên hiệp" }, false)).toEqual(xianxiaOpeningCheck());
  });
});

describe("mở đầu kịch bản lịch sử", () => {
  it("biên tập viên chấm cả giữ chân lẫn đúng sự thật, không lẫn luật bàn tay vàng", () => {
    const p = reviewPrompt("Đêm 30 Tết.", historyOpeningCheck());
    expect(p.system).toBe(`[${StoryPromptKey.HistoryEditorRole}]`);
    for (const rule of historyOpeningRules()) expect(p.prompt).toContain(rule);
    for (const rule of xianxiaOpeningCheck().rules) expect(p.prompt).not.toContain(rule);
  });

  it("luật mở đầu lịch sử đọc từ khoá riêng của kho", () => {
    expect(historyOpeningRules()).toEqual([`[${StoryPromptKey.HistoryOpeningRules}#1]`, `[${StoryPromptKey.HistoryOpeningRules}#2]`, `[${StoryPromptKey.HistoryOpeningRules}#3]`]);
  });

  it("system người viết dựng từ khoá writer_system kèm luật không hư cấu và giọng mẫu", () => {
    const system = historyWriterSystem();
    expect(system).toContain(`[${StoryPromptKey.HistoryWriterSystem}]`);
    expect(system).toContain(`[${StoryPromptKey.HistoryNoFictionRules}#1]`);
    expect(system).toContain(`[${StoryPromptKey.HistoryExemplar}]`);
  });
});
