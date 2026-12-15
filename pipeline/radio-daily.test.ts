import { afterEach, expect, it, vi } from "vitest";
import { aiUsage, chapters, series, videos } from "@/db/schema";
import { LIFE_GENRE } from "@/lib/story/life";
import { VisualFormat } from "@/lib/story/visual-format";
import { writeFreshLifeStories } from "./daily";

const mocks = vi.hoisted(() => ({ database: vi.fn() }));
vi.mock("@/db", () => ({ db: mocks.database }));
vi.mock("@/lib/secrets", () => ({ loadSecrets: vi.fn() }));
vi.mock("@/lib/prompts/store", async (load) => ({
  ...await load<typeof import("@/lib/prompts/store")>(), loadPromptPack: vi.fn(),
}));
vi.mock("@/lib/notify", async (load) => ({
  ...await load<typeof import("@/lib/notify")>(), notify: vi.fn(),
}));
vi.mock("@/lib/ai/studio-pause", async (load) => ({
  ...await load<typeof import("@/lib/ai/studio-pause")>(), studioAiPaused: async () => false,
}));
vi.mock("@/lib/story/service", async (load) => ({
  ...await load<typeof import("@/lib/story/service")>(),
  writeChapterStep: async () => ({ enough: true, words: 1000, openingGate: null }),
}));
afterEach(() => vi.clearAllMocks());

it.each([
  ["chuyen-doi", VisualFormat.RADIO],
  ["main", VisualFormat.SCENES],
])("AC-1 tự duyệt trên %s lưu đúng định dạng của video mới", async (channel, expected) => {
  const owner = { id: 2, targetWords: 1000, genre: LIFE_GENRE, channel, autoApprove: true, title: "Truyện" };
  const drafts = [1, 2].map((number) => ({ id: number, number, title: "Nhà cũ", status: "outline", content: "", factIssues: null }));
  const saveVideo = vi.fn();
  mocks.database.mockReturnValue({
    select: () => ({ from: (table: unknown) => {
      if (table === series) return { where: async () => [owner] };
      if (table === chapters) return { where: () => ({ orderBy: async () => drafts }) };
      throw new Error("Unexpected select");
    } }),
    update: () => ({ set: () => ({ where: vi.fn() }) }),
    insert: (table: unknown) => {
      if (table === videos) return { values: saveVideo };
      if (table === aiUsage) return { values: () => ({ onConflictDoUpdate: vi.fn() }) };
      throw new Error("Unexpected insert");
    },
  });

  await writeFreshLifeStories(1);

  expect(saveVideo).toHaveBeenCalledExactlyOnceWith({ chapterId: 1, visualFormat: expected });
});
