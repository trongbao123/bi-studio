import { afterEach, describe, expect, it, vi } from "vitest";
import type { Chapter, Series } from "@/db/schema";
import { PipelinePromptKey } from "@/lib/prompts/enums/PipelinePromptKey.enum";
import { PromptPackError } from "@/lib/prompts/errors";
import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "../tests/fixtures/prompt-pack";

vi.mock("@/lib/ai", () => ({ textProvider: vi.fn() }));
vi.mock("@/lib/crew/lessons", () => ({ lessonsFor: vi.fn(async () => []), withCrewLessons: ({ text }: { text: string }) => text }));

/** Truyện tiên hiệp giả. */
const XIANXIA = { id: 1, title: "Truyện Giả", genre: "Tiên hiệp", channel: "main", bible: "bible giả", premise: "cốt truyện giả", style: "" } as unknown as Series;
/** Truyện đời giả. */
const LIFE = { id: 2, title: "Kênh Giả", genre: "Chuyện đời", channel: "main", bible: "b", premise: "", style: "" } as unknown as Series;
/** Chương giả. */
const CHAPTER = { number: 3, title: "Tiêu đề chương giả", outline: "Lời hứa: cảnh giả", content: "nội dung giả" } as unknown as Chapter;

/** Mô tả của một trường trong schema zod. */
function describeField(schema: { shape: Record<string, { description?: string }> }, field: string): string {
  return schema.shape[field]?.description ?? "";
}

afterEach(() => {
  installPromptPack(buildFixturePack());
});

describe("pipeline/prompts — prompt meta và ảnh đọc từ kho (PROMPTS-PRIVATE AC-1, AC-6)", () => {
  it("metaRequest tiên hiệp: system + prompt dựng từ khoá, kèm khối từ khoá và xu hướng", async () => {
    const { metaRequest } = await import("./prompts");
    const request = metaRequest(XIANXIA, CHAPTER, "kw một", { titlePatterns: ["mẫu A"], thumbnailPatterns: ["mẫu B"] });
    expect(request.system).toContain(`[${PipelinePromptKey.MetaSystemXianxia}]`);
    expect(request.prompt).toContain(`[${PipelinePromptKey.MetaXianxiaUser}]`);
    expect(request.prompt).toContain(`[${PipelinePromptKey.MetaSeoBlock}]`);
    expect(request.prompt).toContain(`[${PipelinePromptKey.MetaTrendHead}]`);
  });

  it("metaRequest chuyện đời: prompt dựng từ khoá life_user, không có khối từ khoá khi thiếu seo", async () => {
    const { metaRequest } = await import("./prompts");
    const request = metaRequest(LIFE, CHAPTER);
    expect(request.prompt).toContain(`[${PipelinePromptKey.MetaLifeUser}]`);
    expect(request.prompt).not.toContain(`[${PipelinePromptKey.MetaSeoBlock}]`);
  });

  it("metaSchema + lifeMetaSchema là hàm, mô tả trường lấy từ kho", async () => {
    const { lifeMetaSchema, metaSchema } = await import("./prompts");
    expect(describeField(metaSchema(), "description")).toContain(`[${PipelinePromptKey.MetaSchemaDescription}]`);
    expect(describeField(lifeMetaSchema(), "tags")).toContain(`[${PipelinePromptKey.MetaLifeSchemaTags}]`);
  });

  it("scenesRequest dựng từ khoá image.scenes_*; kiểu vẽ lấy từ artStyle()", async () => {
    const { artStyle, scenesRequest } = await import("./prompts");
    const request = scenesRequest("look", ["cảnh một"]);
    expect(request.system).toContain(`[${PipelinePromptKey.ImageScenesSystem}]`);
    expect(request.prompt).toContain(`[${PipelinePromptKey.ImageScenesUser}]`);
    expect(artStyle()).toContain(`[${PipelinePromptKey.ImageArtStyle}]`);
  });

  it("AC-3: thiếu khoá trong pack → builder chính throw PromptPackError, không trả chuỗi thiếu", async () => {
    const { metaRequest } = await import("./prompts");
    const pack = { ...buildFixturePack() } as Record<string, unknown>;
    delete pack[PipelinePromptKey.MetaSystemXianxia];
    installPromptPack(pack as never);
    expect(() => metaRequest(XIANXIA, CHAPTER)).toThrow(PromptPackError);
  });
});
