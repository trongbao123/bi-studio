import { afterEach, describe, expect, it } from "vitest";
import type { Chapter, Series } from "@/db/schema";
import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import { LIFE_SCENE_CRITIC_RULE, LIFE_SCENE_OPENING_RULE, LIFE_SCENE_OUTLINE_RULE } from "./constants/life-opening.constant";
import { lifeChapterPrompt, lifeOpeningCheck, lifeOutlinePrompt, lifeScriptRules, LIFE_TARGET_WORDS } from "./life";
import { lifeRivalOpeningBlock } from "./life-rival-opening";

const SERIES = { genre: "Chuyện đời", title: "Kênh", bible: "", style: "", targetWords: LIFE_TARGET_WORDS } as unknown as Series;
const CHAPTER = { number: 40, title: "Chương", outline: "dàn ý", elderProfile: null, storyBible: null } as unknown as Chapter;
const STORY_NAME = "Giữ tiền phòng thân";

afterEach(() => installPromptPack(buildFixturePack()));

describe("AC-1 AC-2 luật mở đầu bằng cảnh xung đột", () => {
  it("dặn đi tiếp cảnh ít nhất 5 phút, không quay ngược, quá khứ 1–2 câu, 3 phút đầu không tả dài", () => {
    const { prompt } = lifeChapterPrompt(SERIES, CHAPTER);

    expect(prompt).toContain(LIFE_SCENE_OPENING_RULE);
    expect(LIFE_SCENE_OPENING_RULE).toMatch(/cảnh xung đột/u);
    expect(LIFE_SCENE_OPENING_RULE).toMatch(/ít nhất 5 phút/u);
    expect(LIFE_SCENE_OPENING_RULE).toMatch(/KHÔNG quay ngược thời gian/u);
    expect(LIFE_SCENE_OPENING_RULE).toMatch(/1–2 câu/u);
    expect(LIFE_SCENE_OPENING_RULE).toMatch(/3 phút[^\n]*không[^\n]*tả cảnh[^\n]*đồ vật/u);
  });
});

describe("AC-3 prompt không còn lời dặn mở lùi thời gian của kho", () => {
  it.each([36, 37, 38, 41])("chương %i không chèn luật mở và mẫu mở của kho", number => {
    const block = lifeRivalOpeningBlock(number, STORY_NAME);

    expect(block).toContain(LIFE_SCENE_OPENING_RULE);
    expect(block).not.toContain("[life.rival_opening_rules");
    expect(block).not.toContain("[life.rival_samples");
  });

  it("kiểu suy ngẫm vẫn mang tên truyện", () => {
    expect(lifeRivalOpeningBlock(41, STORY_NAME)).toContain(STORY_NAME);
  });

  it("biên tập viên không còn đòi cụm mở lùi thời gian và được dặn luật mới", () => {
    installPromptPack({ ...buildFixturePack(), "life.opening_editor": { t: "kiểu (sốc + 'Mọi chuyện bắt đầu từ' / ngẫm)" } });

    expect(lifeOpeningCheck().editor).toBe("kiểu (sốc / ngẫm)");
    expect(lifeOpeningCheck().rules).toContain(LIFE_SCENE_CRITIC_RULE);
    expect(lifeScriptRules()).toContain(LIFE_SCENE_CRITIC_RULE);
  });
});

describe("AC-6 dàn ý mới", () => {
  it("hồi 1 tiếp diễn cảnh mở đầu, chuyện quá khứ đặt sau, độ dài 17.000 từ", () => {
    installPromptPack({ ...buildFixturePack(), "life.outline_prompt": { t: `${buildOutlineTemplate()} cho truyện ~2 giờ (~25.000 từ): mở` } });

    const { prompt } = lifeOutlinePrompt(SERIES, [], 2);

    expect(prompt).toContain(LIFE_SCENE_OUTLINE_RULE);
    expect(prompt).toContain("khoảng 90 phút (~17.000 từ)");
    expect(prompt).not.toContain("25.000");
    expect(LIFE_SCENE_OUTLINE_RULE).toMatch(/tiếp diễn[^\n]*cảnh/u);
    expect(LIFE_SCENE_OUTLINE_RULE).toMatch(/quá khứ đặt sau/u);
  });
});

function buildOutlineTemplate(): string {
  const entry = buildFixturePack()["life.outline_prompt"] as { t: string };

  return entry.t;
}
