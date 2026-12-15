import { describe, expect, it, vi } from "vitest";
import type { Chapter, Series } from "@/db/schema";
import type { RoutedTextProvider } from "@/lib/ai/types";
import { generateLifeElderCandidate } from "./life-elder-candidate";

/** DB mutation must never be part of candidate generation or preview. */
const writes = vi.hoisted(() => ({ insert: vi.fn(), update: vi.fn(), delete: vi.fn() }));
vi.mock("@/db", () => ({ db: () => writes }));

describe("LIFE-ELDER-AUDIENCE nonpersisting candidate", () => {
  it("AC-9 rejects non-life source before invoking AI or writing records", async () => {
    const ai = { name: "synthetic", generateJson: vi.fn(), generateText: vi.fn() } as unknown as RoutedTextProvider;
    const chapter = { id: 11, number: 4, title: "Nguồn giả", outline: "Cốt truyện giả", content: "Bản cũ" } as Chapter;
    const series = { id: 3, genre: "Tiên hiệp" } as Series;
    await expect(generateLifeElderCandidate({ chapter, series, ai })).rejects.toThrow();
    expect(ai.generateJson).not.toHaveBeenCalled();
    expect(ai.generateText).not.toHaveBeenCalled();
    expect(writes.insert).not.toHaveBeenCalled();
    expect(writes.update).not.toHaveBeenCalled();
    expect(writes.delete).not.toHaveBeenCalled();
  });

  it("AC-10 AI failure leaves original chapter and series intact", async () => {
    const ai = { name: "synthetic", generateJson: vi.fn().mockRejectedValue(new Error("synthetic provider unavailable")), generateText: vi.fn() } as unknown as RoutedTextProvider;
    const chapter = { id: 11, number: 4, title: "Con dâu đòi nhà", outline: "Mẹ giữ sổ đỏ", content: "Bản cũ" } as Chapter;
    const series = { id: 3, genre: "Chuyện đời", title: "Kênh giả", bible: "Định hướng", style: "", targetWords: 11000 } as Series;
    const originalChapter = structuredClone(chapter);
    const originalSeries = structuredClone(series);
    await expect(generateLifeElderCandidate({ chapter, series, ai })).rejects.toThrow();
    expect(chapter).toEqual(originalChapter);
    expect(series).toEqual(originalSeries);
    expect(writes.insert).not.toHaveBeenCalled();
    expect(writes.update).not.toHaveBeenCalled();
    expect(writes.delete).not.toHaveBeenCalled();
  });
});
