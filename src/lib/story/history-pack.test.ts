import { afterEach, describe, expect, it } from "vitest";
import type { Series } from "@/db/schema";
import { StoryPromptKey } from "@/lib/prompts/enums/StoryPromptKey.enum";
import { PromptPackError } from "@/lib/prompts/errors";
import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import { HISTORY_PART_WORDS, historyBible, historyContinueTask, historyOutlinePrompt, historyPremise, historyStyle, historyActs } from "./history";
import { historyContinuePrompt } from "./prompts";

/** Bộ lịch sử giả. */
const SERIES = { id: 1, title: "Kênh giả", genre: "Lịch sử", bible: "bible giả", style: "" } as Series;

/** Mục tiêu độ dài kịch bản thử (từ). */
const TARGET_WORDS = 15500;

afterEach(() => {
  installPromptPack(buildFixturePack());
});

describe("prompt lịch sử đọc từ kho (PROMPTS-PRIVATE AC-1, AC-3, AC-6)", () => {
  it("hằng của kênh là hàm đọc kho: style, premise, bible, ba hồi", () => {
    expect(historyStyle()).toBe(`[${StoryPromptKey.HistoryStyle}]`);
    expect(historyPremise()).toBe(`[${StoryPromptKey.HistoryPremise}]`);
    expect(historyBible()).toBe(`[${StoryPromptKey.HistoryBible}]`);
    expect(historyActs()).toEqual([`[${StoryPromptKey.HistoryActs}#1]`, `[${StoryPromptKey.HistoryActs}#2]`, `[${StoryPromptKey.HistoryActs}#3]`]);
  });

  it("lượt viết tiếp giữa kịch bản dùng khoá continue_part, lượt cuối dùng continue_final", () => {
    const middle = historyContinueTask(5000, TARGET_WORDS);
    const last = historyContinueTask(14000, TARGET_WORDS);

    expect(middle).toContain(`[${StoryPromptKey.HistoryContinuePart}] 5000 ${TARGET_WORDS} ${HISTORY_PART_WORDS} `);
    expect(middle).toContain(`[${StoryPromptKey.HistoryContinueCommon}]`);
    expect(last).toContain(`[${StoryPromptKey.HistoryContinueFinal}] 14000 ${TARGET_WORDS} ${HISTORY_PART_WORDS} `);
  });

  it("gói lượt viết tiếp gồm phần nền, số từ đã viết, phần đã viết và nhiệm vụ", () => {
    const p = historyContinuePrompt({ system: "SYS", prompt: "NỀN" }, "một hai ba", TARGET_WORDS);
    expect(p.system).toBe("SYS");
    expect(p.prompt).toContain(`[${StoryPromptKey.HistoryContinuePrompt}] NỀN 3 một hai ba `);
  });

  it("dàn ý đề tài mới đọc khoá outline_prompt với tiêu đề, danh sách đã có và số thứ tự", () => {
    const p = historyOutlinePrompt(SERIES, [{ number: 4, title: "Đề tài cũ" }], 3);
    expect(p.system).toContain(`[${StoryPromptKey.HistoryWriterSystem}]`);
    expect(p.prompt).toContain(`[${StoryPromptKey.HistoryOutlinePrompt}] Kênh giả bible giả - Đề tài cũ 3 5 7 `);
  });

  it("template thiếu một biến builder truyền thì không cài được, {{biến}} không bao giờ tới AI (AC-3)", () => {
    const pack = { ...buildFixturePack(), [StoryPromptKey.HistoryOutlinePrompt]: { t: "chỉ có {{title}}" } };
    expect(() => installPromptPack(pack)).toThrow(PromptPackError);
  });
});
