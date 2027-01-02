import { fixturePlaybook } from "../tests/fixtures/life-meta-playbook";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Chapter, Series } from "@/db/schema";
import { textProvider } from "@/lib/ai";
import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { PipelinePromptKey } from "@/lib/prompts/enums/PipelinePromptKey.enum";
import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "../tests/fixtures/prompt-pack";

vi.mock("@/db", () => ({ db: () => ({ select: () => ({ from: () => ({ where: async () => [{ key: "life_meta_playbook_default_v1", value: fixturePlaybook }] }) }) }) }));
vi.mock("@/lib/ai", () => ({ textProvider: vi.fn() }));
vi.mock("@/lib/crew/lessons", () => ({ lessonsFor: vi.fn(async () => []), withCrewLessons: ({ text }: { text: string }) => text }));

vi.mock("@/lib/youtube", () => ({ loadLifeMetadataChannel: vi.fn(async () => ({ name: "Kênh", url: "https://www.youtube.com/@kenh" })) }));

const series = { id: 1, title: "Kênh", genre: "Chuyện đời", channel: "main", bible: "b", premise: "", style: "" } as unknown as Series;
const chapter = {
  number: 3,
  title: "Vợ Chồng Sống Chung 20 Năm, Đêm Ấy Chị Đọc Tin Nhắn Trong Điện Thoại Chồng",
  outline: "Người kể: người vợ, xưng tôi\nLời hứa: Chị đọc tin nhắn trong điện thoại chồng giữa bếp.\nChữ thumbnail: VỢ CŨ TRỞ VỀ",
  content: "Vợ chồng sống chung 20 năm. Chị nhìn thấy tin nhắn trong điện thoại chồng. Vợ cũ trở về, chồng giấu tin nhắn lạ.",
} as unknown as Chapter;

const metaWith = (thumb: { b: string; a: string; c: string }) => ({
  title: "20 năm sống chung, vợ đọc tin nhắn trong điện thoại chồng",
  titleAlternatives: ["Phương án 2", "Phương án 3"],
  description: "Chị nhìn thấy tin nhắn trong điện thoại chồng. Họ đã sống chung 20 năm. Liệu chị có dám hỏi anh?",
  tags: ["vợ cũ trở về", "chồng bỏ vợ", "người chồng bội bạc"],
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

describe("metaRequest chuyện đời — nguồn thật thay dàn ý private cũ (N20)", () => {
  it("uses elder title and thumbnail rules for fresh publication copy", async () => {
    installPromptPack(buildFixturePack());
    const { metaRequest, lifeMetaSchema } = await import("./prompts");
    const elder = { ...chapter, elderProfile: { age: 68 } } as Chapter;
    const { system } = metaRequest({ series, chapter: elder, publication: { playbook: fixturePlaybook, channel: { name: "Test", url: "" } } });
    expect(system).toContain("[life.elder_title_rule]");
    expect(system).toContain("[life.thumb_text_rule]");
    expect(system).not.toContain("3–12 từ");
    expect(lifeMetaSchema(fixturePlaybook, true).shape.thumbnailText.description).toContain("[life.thumb_text_rule]");
  });

  it("gửi toàn bộ lời kể, không lấy lời hứa dàn ý làm bằng chứng", async () => {
    const { metaRequest } = await import("./prompts");
    const { prompt } = metaRequest({ series, chapter, publication: { playbook: fixturePlaybook, channel: { name: "Test", url: "" } } });
    expect(prompt).not.toContain(`[${PipelinePromptKey.MetaLifeUser}]`);
    expect(JSON.parse(prompt).sourceStory).toBe(chapter.content);
    expect(prompt).not.toContain(chapter.title);
    expect(prompt).not.toContain("Chị đọc tin nhắn trong điện thoại chồng giữa bếp.");
  });
});

describe("videoMeta chuyện đời — chữ thumbnail chỉ dùng vai vế của lời hứa (AC-7)", () => {
  const generateJson = vi.fn();
  const generateDraft = vi.fn();
  const passed = { title: [], description: [], thumbnailText: [], thumbnailTextConfront: [], thumbnailTextReversal: [] };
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
    generateDraft.mockReset();
    generateJson.mockReset().mockImplementation(async request => {
      if (request.system.includes("KIỂM ĐỊNH ĐỘC LẬP")) {
        const { finalPublication } = JSON.parse(request.prompt);
        return finalPublication.thumbnailText.includes("MẸ") ? { ...passed, thumbnailText: ["Mẹ ép tái hợp không có trong lời kể"] } : passed;
      }
      return generateDraft();
    });
    vi.mocked(textProvider).mockReset().mockReturnValue({ name: "fake", generateText: vi.fn(), generateJson } as never);
  });

  it("gửi bản học và hai dòng đầu của ba đối thủ liên quan qua job SEO", async () => {
    const { videoMeta } = await import("./prompts");
    const examples = ["Vợ đọc tin nhắn", "Chồng giấu điện thoại", "20 năm sống chung"].map(title => ({
      title, description: "Lời mở đầu\nTóm tắt\nDòng không gửi cho AI",
    }));
    const context = {
      playbook: { ...fixturePlaybook, titleRules: "Mở bằng vật chứng của cú lật", examples },
      channel: { name: "Kênh", url: "https://www.youtube.com/@kenh" },
    };
    generateDraft.mockResolvedValue(metaWith({ b: "VỢ CŨ TRỞ VỀ", a: "CHỒNG GIẤU TIN NHẮN LẠ", c: "VỢ ĐỌC TIN NHẮN LẠ" }));
    await videoMeta({ series, chapter, publication: context });

    const { prompt, job } = generateJson.mock.calls[0][0];
    expect(job).toBe("seo");
    expect(prompt).toContain(context.playbook.titleRules);
    for (const example of examples) {
      expect(prompt).toContain(example.title);
    }
    expect(prompt).toContain("Tóm tắt");
    expect(prompt).not.toContain("Dòng không gửi cho AI");
  });

  it("có chữ sai vai (MẸ ÉP TÁI HỢP) → sinh lại 1 lần kèm lưu ý, lượt 2 đúng thì dùng", async () => {
    generateDraft.mockResolvedValueOnce(metaWith({ b: "MẸ ÉP TÁI HỢP", a: "CHỒNG GIẤU TIN NHẮN LẠ", c: "VỢ ĐỌC TIN NHẮN LẠ" })).mockResolvedValueOnce(metaWith({ b: "CHỒNG GIẤU TIN NHẮN LẠ", a: "VỢ CŨ TRỞ VỀ", c: "VỢ ĐỌC TIN NHẮN LẠ" }));
    const { videoMeta } = await import("./prompts");
    const meta = await videoMeta({ series, chapter });
    expect(generateJson).toHaveBeenCalledTimes(4);
    expect((generateJson.mock.calls[2][0] as { prompt: string }).prompt).toContain("Mẹ ép tái hợp không có trong lời kể");
    expect(meta.thumbnailText).toBe("CHỒNG GIẤU TIN NHẮN LẠ");
  });

  it("AC5 + META-GATE-HOLD AC-1 sinh lại vẫn sai thì giữ bản tốt nhất kèm lỗi, không lấy lời hứa dàn ý thay làm bằng chứng", async () => {
    generateDraft.mockResolvedValue(metaWith({ b: "MẸ ÉP TÁI HỢP", a: "CON TRAI ĐÒI NHÀ", c: "MẸ BÁN NHÀ" }));
    const { videoMeta } = await import("./prompts");
    const meta = await videoMeta({ series, chapter });
    expect(meta.metadataIssues?.join(" ")).toContain("Mẹ ép tái hợp không có trong lời kể");
    expect(generateDraft).toHaveBeenCalledTimes(3);
  });

  it("sinh lại vẫn chỉ thiếu thẻ thì không giữ video, dùng các thẻ đã có", async () => {
    const draft = metaWith({ b: "VỢ CŨ TRỞ VỀ", a: "CHỒNG GIẤU TIN NHẮN LẠ", c: "VỢ ĐỌC TIN NHẮN LẠ" });
    generateDraft.mockResolvedValue({ ...draft, tags: ["vợ cũ trở về", "chồng bỏ vợ"] });
    const { videoMeta } = await import("./prompts");
    const meta = await videoMeta({ series, chapter });

    expect(generateDraft).toHaveBeenCalledTimes(3);
    expect(meta.metadataIssues).toBeUndefined();
    expect(meta.tags).toEqual(expect.arrayContaining(["vợ cũ trở về", "chồng bỏ vợ"]));
  });

  it("làm lại riêng metadata giữ tiêu đề đang đi cùng thumbnail", async () => {
    const { refreshLifeMetadata } = await import("./prompts");
    const existing = { ...metaWith({ b: "VỢ CŨ TRỞ VỀ", a: "CHỒNG GIẤU TIN NHẮN LẠ", c: "VỢ ĐỌC TIN NHẮN LẠ" }), title: "20 năm sống chung, vợ đọc tin nhắn trong điện thoại chồng" };
    generateDraft.mockResolvedValue(metaWith({ b: "VỢ CŨ TRỞ VỀ", a: "CHỒNG GIẤU TIN NHẮN LẠ", c: "VỢ ĐỌC TIN NHẮN LẠ" }));
    const result = await refreshLifeMetadata({ series, chapter, existing });
    expect(result.title).toBe(existing.title);
    expect(result.description.split("\n")[0]).toBe(existing.title);
    const repaired = await refreshLifeMetadata({ series, chapter, existing: { ...existing, title: "Cái kết đắng!" } });
    expect(repaired.title).toBe(existing.title);
  });

  it("LIFE-TRUE AC-5 làm lại metadata của chuyện có thật vẫn ghép nguồn báo và giữ dấu", async () => {
    const { refreshLifeMetadata } = await import("./prompts");
    const trueLife = { key: "a", sources: ["https://bao-mot.vn/a"] };
    const draft = metaWith({ b: "VỢ CŨ TRỞ VỀ", a: "CHỒNG GIẤU TIN NHẮN LẠ", c: "VỢ ĐỌC TIN NHẮN LẠ" });
    generateDraft.mockResolvedValue(draft);
    const result = await refreshLifeMetadata({ series, chapter, existing: { ...draft, trueLife } });
    expect(result.trueLife).toEqual(trueLife);
    expect(result.description).toContain(trueLife.sources[0]);
  });

  it("AC5 chữ đã đúng thì một lượt viết và một lượt audit", async () => {
    generateDraft.mockResolvedValue(metaWith({ b: "VỢ CŨ TRỞ VỀ", a: "CHỒNG GIẤU TIN NHẮN LẠ", c: "VỢ ĐỌC TIN NHẮN LẠ" }));
    const { videoMeta } = await import("./prompts");
    await videoMeta({ series, chapter });
    expect(generateJson).toHaveBeenCalledTimes(2);
  });

  it("dùng tiêu đề video đã kiểm theo lời hứa của truyện", async () => {
    generateDraft.mockResolvedValue(metaWith({ b: "VỢ CŨ TRỞ VỀ", a: "CHỒNG GIẤU TIN NHẮN LẠ", c: "VỢ ĐỌC TIN NHẮN LẠ" }));
    const { videoMeta } = await import("./prompts");
    expect((await videoMeta({ series, chapter })).title).toBe("20 năm sống chung, vợ đọc tin nhắn trong điện thoại chồng");
  });
});
