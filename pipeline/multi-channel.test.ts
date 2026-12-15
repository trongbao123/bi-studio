import { afterEach, describe, expect, it } from "vitest";
import type { Chapter, Series } from "@/db/schema";
import { channelProfile, publishSpacingDays, titleMatches } from "@/lib/channel-profile";
import { chapterPrompt, continuePrompt, outlinePrompt } from "@/lib/story/prompts";
import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { installPromptPack } from "@/lib/prompts/store";
import { LIFE_GENRE, lifePilot, lifeSeeds, pilotOutline } from "@/lib/story/life";
import { buildFixturePack } from "../tests/fixtures/prompt-pack";
import { isChannelKey, MAIN_CHANNEL, ytKey } from "@/lib/youtube";
import { ctaComment } from "./comment";
import { composeDescription, hashtagsFor } from "./description";
import { pickPublishSlot, pickSpacedSlot } from "./episode-plan";
import { genreSeeds } from "./vidiq";

const series = (o: Partial<Series> = {}): Series => ({
  id: 9, title: "Chuyện Đời Lắng Đọng", genre: LIFE_GENRE, premise: "p", bible: "b", style: "", targetWords: 1700,
  autopilot: true, autoApprove: true, chaptersPerDay: 1, episodeChapters: 0, ttsVoice: "Charon", makeShort: true,
  autoPublish: true, channel: "chuyen-doi", voiceStyle: "v", createdAt: new Date(), ...o,
});
const chapter = (o: Partial<Chapter> = {}): Chapter => ({
  id: 1, seriesId: 9, number: 1, title: lifePilot()[0].title, outline: pilotOutline(lifePilot()[0]), content: "", summary: "",
  status: "outline", elderProfile: null, dossier: null, factIssues: null, openingStyle: null, openingGate: null, storyBible: null, createdAt: new Date(), updatedAt: new Date(), ...o,
});

describe("khoá kênh", () => {
  it("kênh gốc giữ key cũ, kênh phụ có hậu tố", () => {
    expect(ytKey(MAIN_CHANNEL)).toBe("youtube");
    expect(ytKey("chuyen-doi")).toBe("youtube:chuyen-doi");
  });
  it("kết nối kênh chuyện đời phải đúng tên kênh (không nhận kênh cá nhân cùng account)", () => {
    expect(titleMatches("chuyen-doi", "Chuyện Đời Lắng Đọng")).toBe(true);
    expect(titleMatches("chuyen-doi", "chuyện đời  lắng đọng")).toBe(true);
    expect(titleMatches("chuyen-doi", "Trọng Bảo Phạm")).toBe(false);
    expect(titleMatches("chuyen-doi", null)).toBe(false);
    expect(titleMatches("main", "Ma Tôn Truyện")).toBe(true);
  });
  it("chặn khoá lạ (dùng trong URL/state OAuth)", () => {
    expect(isChannelKey("chuyen-doi")).toBe(true);
    expect(isChannelKey("Chuyen Doi")).toBe(false);
    expect(isChannelKey("a.b")).toBe(false);
    expect(isChannelKey("")).toBe(false);
  });
});

describe("pickSpacedSlot", () => {
  const now = new Date("2026-11-17T00:00:00Z");
  it("chưa có video nào → như pickPublishSlot", () => {
    expect(pickSpacedSlot([], 8, 3, now)).toEqual(pickPublishSlot([], 8, now));
  });
  it("cách video gần nhất đúng 3 ngày", () => {
    expect(pickSpacedSlot([new Date("2026-11-18T08:00:00Z")], 8, 3, now).toISOString()).toBe("2026-11-21T08:00:00.000Z");
  });
  it("video cũ đã qua lâu → khung sớm nhất từ hôm nay", () => {
    expect(pickSpacedSlot([new Date("2026-11-01T08:00:00Z")], 8, 3, now).toISOString()).toBe("2026-11-17T08:00:00.000Z");
  });
  it("gap 1 = mỗi ngày như cũ", () => {
    const taken = [new Date("2026-11-17T08:00:00Z")];
    expect(pickSpacedSlot(taken, 8, 1, now)).toEqual(pickPublishSlot(taken, 8, now));
  });
  it("hồ sơ kênh: chuyện đời 2 ngày, còn video tồn xếp hạng thì mỗi ngày; kênh gốc mỗi ngày", () => {
    expect(channelProfile("chuyen-doi").publishEveryDays).toBe(2);
    expect(publishSpacingDays(channelProfile("chuyen-doi"), 3)).toBe(1);
    expect(publishSpacingDays(channelProfile("chuyen-doi"), 0)).toBe(2);
    expect(publishSpacingDays(channelProfile("main"), 3)).toBe(1);
    expect(channelProfile("main").publishEveryDays).toBe(1);
    expect(channelProfile("la").publishEveryDays).toBe(1);
  });
});

describe("prompt chuyện đời", () => {
  it("chương = truyện độc lập: system dựng từ khoá writer của chuyện đời", () => {
    const p = chapterPrompt(series(), [], chapter());
    expect(p.prompt).toContain(lifePilot()[0].title);
    expect(p.system).toContain(`[${LifePromptKey.WriterSystem}]`);
  });
  it("viết tiếp chuyện đời dựng từ khoá kết/giữa truyện kèm phần chung", () => {
    const base = chapterPrompt(series(), [], chapter());
    const p = continuePrompt(base, "Mẹ ơi.", 1700, true);
    expect(p.prompt).toContain(`[${LifePromptKey.ContinueFinal}]`);
  });
  it("hết truyện nạp sẵn: prompt nghĩ truyện mới dựng từ khoá outline và nhắc truyện đã có", () => {
    const p = outlinePrompt(series(), [chapter()], 5);
    expect(p.prompt).toContain(`[${LifePromptKey.OutlinePrompt}]`);
    expect(p.prompt).toContain(lifePilot()[0].title);
  });
  it("bộ tiên hiệp không dùng khoá writer của chuyện đời", () => {
    const p = chapterPrompt(series({ genre: "Tiên hiệp", channel: "main" }), [], chapter());
    expect(p.system).not.toContain(`[${LifePromptKey.WriterSystem}]`);
  });
  it("truyện thử nghiệm lấy từ danh sách khoá, số lượng theo kho", () => {
    expect(lifePilot().length).toBeGreaterThan(0);
    expect(lifePilot()[0].title).toContain(`[${LifePromptKey.PilotTitles}#1]`);
  });
});

describe("chữ theo kênh", () => {
  it("hashtag + từ khóa vidIQ theo ngách", () => {
    expect(hashtagsFor([], "chuyen-doi")).toContain("#ChuyenDoi");
    expect(hashtagsFor([])).toContain("#TruyenTuTien");
    expect(genreSeeds(LIFE_GENRE)).toEqual(lifeSeeds());
  });
  it("mô tả dùng link kênh được truyền vào", () => {
    const d = composeDescription("Thân bài", [], [], [], "", "https://www.youtube.com/channel/UCnew");
    expect(d).toContain("https://www.youtube.com/channel/UCnew?sub_confirmation=1");
    expect(d).not.toContain("mới mỗi ngày");
  });
  it("bình luận kênh chuyện đời nói theo 'câu chuyện', nhịp đăng của kênh", () => {
    const c = ctaComment({ seriesTitle: "X", playlistUrl: null, channelUrl: "https://y", publishHour: "15h", cadence: "chuyện mới mỗi tuần" });
    expect(c).toContain("câu chuyện");
    expect(c).toContain("chuyện mới mỗi tuần");
    expect(c).not.toContain("tập mới mỗi ngày");
  });
});

describe("giọng theo người kể", () => {
  afterEach(() => installPromptPack(buildFixturePack()));

  it("mẹ kể (chồng tôi) → giọng nữ, bố kể (vợ tôi) → giọng nam", async () => {
    const cues = {
      [LifePromptKey.FemaleBodyCues]: { list: ["chồng tôi"] },
      [LifePromptKey.MaleBodyCues]: { list: ["vợ tôi"] },
      [LifePromptKey.FemaleTitleCues]: { list: ["không-có-cụm-này-nữ"] },
      [LifePromptKey.MaleTitleCues]: { list: ["không-có-cụm-này-nam"] },
    };
    installPromptPack({ ...buildFixturePack(), ...cues });
    const { lifeVoice, LIFE_TTS_VOICE, LIFE_TTS_VOICE_FEMALE } = await import("@/lib/story/life");
    expect(lifeVoice("Chồng tôi mất khi thằng út lên bốn. Chồng tôi để lại…")).toBe(LIFE_TTS_VOICE_FEMALE);
    expect(lifeVoice("Vợ tôi bỏ đi năm con bé lên ba.")).toBe(LIFE_TTS_VOICE);
    expect(lifeVoice("Tôi đứng ngoài cổng.")).toBe(LIFE_TTS_VOICE);
  });
});
