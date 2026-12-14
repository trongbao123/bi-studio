import { describe, expect, it, vi } from "vitest";
import { StoryPromptKey } from "@/lib/prompts/enums/StoryPromptKey.enum";

vi.mock("@/lib/ai", () => ({ textProvider: vi.fn() }));
vi.mock("@/lib/crew/lessons", () => ({ lessonsFor: vi.fn(async () => []), withCrewLessons: ({ text }: { text: string }) => text }));

describe("prompt của pipeline lịch sử đọc từ kho (PROMPTS-PRIVATE AC-1, AC-6)", () => {
  it("system SEO và mô tả schema SEO lấy từ khoá history.meta_*", async () => {
    const { historyMetaSchema, historyMetaSystem } = await import("./history-meta");
    const shape = historyMetaSchema().shape;
    expect(historyMetaSystem()).toBe(`[${StoryPromptKey.HistoryMetaSystem}]`);
    expect(shape.title.description).toBe(`[${StoryPromptKey.HistoryMetaTitleDesc}]`);
    expect(shape.description.description).toBe(`[${StoryPromptKey.HistoryMetaDescriptionDesc}]`);
    expect(shape.tags.description).toBe(`[${StoryPromptKey.HistoryMetaTagsDesc}]`);
    expect(shape.thumbnailText.description).toBe(`[${StoryPromptKey.HistoryMetaThumbnailDesc}]`);
  });

  it("prompt ảnh dự phòng cho thumbnail nhận tên chương làm biến", async () => {
    const { thumbnailFallbackPrompt } = await import("./history-script");
    expect(thumbnailFallbackPrompt("Tên chương")).toBe(`[${StoryPromptKey.HistoryThumbnailFallback}] Tên chương`);
  });

  it("ngữ cảnh QC của kênh lịch sử đọc từ khoá history.qc_context", async () => {
    const { historyQcContext } = await import("./history-revision");
    expect(historyQcContext()).toBe(`[${StoryPromptKey.HistoryQcContext}]`);
  });
});
