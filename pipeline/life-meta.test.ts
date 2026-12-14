import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Chapter, Series } from "@/db/schema";
import { textProvider } from "@/lib/ai";
import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { PipelinePromptKey } from "@/lib/prompts/enums/PipelinePromptKey.enum";
import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "../tests/fixtures/prompt-pack";

vi.mock("@/lib/ai", () => ({ textProvider: vi.fn() }));
vi.mock("@/lib/crew/lessons", () => ({ lessonsFor: vi.fn(async () => []), withCrewLessons: ({ text }: { text: string }) => text }));

const series = { id: 1, title: "Kênh", genre: "Chuyện đời", channel: "main", bible: "b", premise: "", style: "" } as unknown as Series;
const chapter = {
  number: 3,
  title: "Vợ Chồng Sống Chung 20 Năm, Đêm Ấy Chị Đọc Tin Nhắn Trong Điện Thoại Chồng",
  outline: "Người kể: người vợ, xưng tôi\nLời hứa: Chị đọc tin nhắn trong điện thoại chồng giữa bếp.\nChữ thumbnail: VỢ CŨ TRỞ VỀ",
  content: "Nội dung truyện.",
} as unknown as Chapter;

const metaWith = (thumb: { b: string; a: string; c: string }) => ({
  title: "Tiêu đề AI tự đặt khác hẳn",
  titleAlternatives: ["Phương án 2", "Phương án 3"],
  description: "mô tả",
  tags: ["chuyện đời"],
  shortTitle: "short #shorts",
  shortDescription: "d",
  shortScript: "s",
  thumbnailCast: "cast",
  thumbnailText: thumb.b,
  thumbnailTextConfront: thumb.a,
  thumbnailTextReversal: thumb.c,
  thumbnailPrompt: "p",
  thumbnailPromptConfront: "p",
  thumbnailPromptReversal: "p",
  characterLook: "look",
});

describe("metaRequest chuyện đời — khoá tiêu đề + lời hứa (LIFE-OPENING-PROMISE AC-6/AC-7)", () => {
  it("prompt có khối LỜI HỨA ĐÃ KHOÁ với tiêu đề, cảnh và chữ thumbnail của dàn ý", async () => {
    const { metaRequest } = await import("./prompts");
    const { prompt } = metaRequest(series, chapter);
    expect(prompt).toContain(`[${PipelinePromptKey.MetaLifeUser}]`);
    expect(prompt).toContain(`[${LifePromptKey.PromiseBlockHead}]`);
    expect(prompt).toContain(chapter.title);
    expect(prompt).toContain("Chị đọc tin nhắn trong điện thoại chồng giữa bếp.");
    expect(prompt).toContain("VỢ CŨ TRỞ VỀ");
  });
});

describe("videoMeta chuyện đời — chữ thumbnail chỉ dùng vai vế của lời hứa (AC-7)", () => {
  const generateJson = vi.fn();
  const roleLexicon = {
    [LifePromptKey.RoleSingle]: { list: ["vợ", "chồng", "mẹ", "con"] },
    [LifePromptKey.RoleCompound]: { list: [] },
    [LifePromptKey.RoleSynonyms]: { list: [] },
    [LifePromptKey.RoleShortForms]: { list: [] },
    [LifePromptKey.RoleNonPairs]: { list: [] },
  };

  afterEach(() => installPromptPack(buildFixturePack()));

  beforeEach(() => {
    installPromptPack({ ...buildFixturePack(), ...roleLexicon });
    generateJson.mockReset();
    vi.mocked(textProvider).mockReset().mockReturnValue({ name: "fake", generateText: vi.fn(), generateJson } as never);
  });

  it("có chữ sai vai (MẸ ÉP TÁI HỢP) → sinh lại 1 lần kèm lưu ý, lượt 2 đúng thì dùng", async () => {
    generateJson.mockResolvedValueOnce(metaWith({ b: "MẸ ÉP TÁI HỢP", a: "CHỒNG GIẤU GÌ", c: "TIN NHẮN LẠ" })).mockResolvedValueOnce(metaWith({ b: "CHỒNG GIẤU GÌ", a: "VỢ CŨ TRỞ VỀ", c: "TIN NHẮN LẠ" }));
    const { videoMeta } = await import("./prompts");
    const meta = await videoMeta(series, chapter);
    expect(generateJson).toHaveBeenCalledTimes(2);
    expect((generateJson.mock.calls[1][0] as { prompt: string }).prompt).toContain(`[${PipelinePromptKey.MetaThumbPromiseNote}]`);
    expect(meta.thumbnailText).toBe("CHỒNG GIẤU GÌ");
  });

  it("sinh lại vẫn sai → bỏ phương án sai, không còn phương án đúng thì dùng chữ đã chốt ở dàn ý", async () => {
    generateJson.mockResolvedValue(metaWith({ b: "MẸ ÉP TÁI HỢP", a: "CON TRAI ĐÒI NHÀ", c: "MẸ BÁN NHÀ" }));
    const { videoMeta } = await import("./prompts");
    const meta = await videoMeta(series, chapter);
    expect(generateJson).toHaveBeenCalledTimes(2);
    const texts = meta as unknown as { thumbnailTextConfront: string; thumbnailTextReversal: string };
    expect([meta.thumbnailText, texts.thumbnailTextConfront, texts.thumbnailTextReversal]).toEqual(["VỢ CŨ TRỞ VỀ", "VỢ CŨ TRỞ VỀ", "VỢ CŨ TRỞ VỀ"]);
  });

  it("chữ đã đúng thì chỉ gọi AI 1 lần", async () => {
    generateJson.mockResolvedValue(metaWith({ b: "VỢ CŨ TRỞ VỀ", a: "CHỒNG GIẤU GÌ", c: "TIN NHẮN LẠ" }));
    const { videoMeta } = await import("./prompts");
    await videoMeta(series, chapter);
    expect(generateJson).toHaveBeenCalledTimes(1);
  });

  it("title trả về là tiêu đề chương đã khoá, không phải tiêu đề AI tự đặt", async () => {
    generateJson.mockResolvedValue(metaWith({ b: "VỢ CŨ TRỞ VỀ", a: "CHỒNG GIẤU GÌ", c: "TIN NHẮN LẠ" }));
    const { videoMeta } = await import("./prompts");
    expect((await videoMeta(series, chapter)).title).toBe(chapter.title);
  });
});
