import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Chapter, Series } from "@/db/schema";
import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import { lifeChapterPrompt } from "./life";
import { currentLifeWording, staleLifeWording } from "./life-wording";

const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

beforeEach(() => warn.mockClear());
afterEach(() => installPromptPack(buildFixturePack()));

describe("câu chữ cũ trong kho được thay theo mục tiêu của truyện", () => {
  it.each([
    ["mỗi truyện khoảng 1 tiếng (~9.000 từ), liền mạch", 17000, "mỗi truyện khoảng 90 phút (~17.000 từ), liền mạch"],
    ["cho truyện ~2 giờ (~25.000 từ): mở", 17000, "cho truyện khoảng 90 phút (~17.000 từ): mở"],
    ["độ dài khoảng 25.000 từ, khoảng 2 giờ. Hết", 17000, "độ dài khoảng 17.000 từ, khoảng 90 phút. Hết"],
    ["truyện khoảng 2 giờ (~25.000 từ)", 25000, "truyện khoảng 135 phút (~25.000 từ)"],
  ])("%s → %i", (source, target, expected) => {
    expect(currentLifeWording({ source, targetWords: target })).toBe(expected);
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    "truyện dài hai tiếng, chừng 25 nghìn chữ",
    "tóm việc sốc rồi Mọi chuyện bắt đầu từ đó",
  ])("không còn khớp thì cảnh báo: %s", source => {
    currentLifeWording({ source, targetWords: 17000 });

    expect(warn).toHaveBeenCalledOnce();
  });

  it("nguồn không nhắc độ dài hay cụm cũ thì im lặng", () => {
    currentLifeWording({ source: "chỉ dặn viết liền mạch, trong ~1.800 từ đầu có 2 sự việc", targetWords: 17000 });

    expect(warn).not.toHaveBeenCalled();
  });

  it("trang theo dõi liệt kê đúng nguồn còn câu chữ cũ", () => {
    installPromptPack({ ...buildFixturePack(), "life.opening_editor": { t: "mở bằng Mọi chuyện bắt đầu ngày đó" } });

    expect(staleLifeWording(["khoảng 1 tiếng (~9.000 từ)"])).toEqual(["life.opening_editor"]);
    expect(staleLifeWording(["dài ba tiếng"])).toContain("Định hướng kênh");
  });

  it("định hướng kênh đưa cho người viết mang độ dài của truyện đang viết", () => {
    const series = { genre: "Chuyện đời", title: "Kênh", bible: "mỗi truyện khoảng 1 tiếng (~9.000 từ)", style: "", targetWords: 17000 } as unknown as Series;
    const chapter = { number: 40, title: "Chương", outline: "dàn ý", elderProfile: null, storyBible: null } as unknown as Chapter;
    installPromptPack({ ...buildFixturePack(), "life.chapter_prompt": buildFixturePack()["life.chapter_prompt"] });

    expect(lifeChapterPrompt(series, chapter).prompt).toContain("khoảng 90 phút (~17.000 từ)");
  });
});
