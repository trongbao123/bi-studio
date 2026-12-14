import { describe, expect, it } from "vitest";
import type { Series } from "@/db/schema";
import { StoryPromptKey } from "@/lib/prompts/enums/StoryPromptKey.enum";
import { seriesSettingsFrom, tropeOf, tropes } from "./tropes";

describe("tropes", () => {
  it("có đủ 4 mô-típ, key và thể loại không trùng", () => {
    const list = tropes();
    const keys = list.map((t) => t.key);
    const genreList = list.map((t) => t.genre);
    const genres = new Set(genreList);

    expect(keys).toEqual(["trungsinh", "xuyenkhong", "hethong", "giaunghe"]);
    expect(genres.size).toBe(4);
  });
  it("ý tưởng mỗi mô-típ đọc từ khoá riêng của kho", () => {
    expect(tropeOf("trungsinh").idea).toBe(`[${StoryPromptKey.XianxiaTropeTrungsinh}]`);
    expect(tropeOf("giaunghe").idea).toBe(`[${StoryPromptKey.XianxiaTropeGiaunghe}]`);
  });
  it("tropeOf báo lỗi rõ khi sai key", () => {
    expect(tropeOf(" hethong ").genre).toContain("hệ thống");
    expect(() => tropeOf("abc")).toThrow(/trungsinh, xuyenkhong, hethong, giaunghe/);
  });
  it("copy cấu hình vận hành từ bộ mẫu, luôn bật autopilot, không copy nội dung", () => {
    const tpl = {
      id: 4, title: "Cũ", genre: "tiên hiệp", premise: "p", bible: "b", style: "s", targetWords: 5000, autopilot: false,
      autoApprove: true, chaptersPerDay: 3, episodeChapters: 3, ttsVoice: "Charon", makeShort: true, autoPublish: true, voiceStyle: "trầm", createdAt: new Date(),
    } as Series;
    const s = seriesSettingsFrom(tpl);
    expect(s).toMatchObject({ autopilot: true, episodeChapters: 3, ttsVoice: "Charon", chaptersPerDay: 3, targetWords: 5000 });
    expect(s).not.toHaveProperty("bible");
    expect(s).not.toHaveProperty("title");
    expect(seriesSettingsFrom(undefined).autopilot).toBe(true);
    // Chủ kênh tự duyệt và tự đẩy video YouTube (14/12/2026): bộ mới không có mẫu cũng không tự đăng.
    expect(seriesSettingsFrom(undefined).autoPublish).toBe(false);
  });
});
