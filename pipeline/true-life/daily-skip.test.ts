import { afterEach, expect, it, vi } from "vitest";
import { chapters, series } from "@/db/schema";
import { LIFE_GENRE } from "@/lib/story/life";
import { writeFreshLifeStories } from "../daily";

const mocks = vi.hoisted(() => ({ database: vi.fn(), switchedOn: vi.fn(), write: vi.fn() }));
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
  ...await load<typeof import("@/lib/story/service")>(), writeChapterStep: mocks.write,
}));
vi.mock("./switch", () => ({ isWriterSwitchedOn: mocks.switchedOn }));
vi.mock("@/lib/ai/chapter-write-quota", () => ({
  chapterWritesRemainFor: async () => true,
  pickChapterWithinQuota: async <T,>(list: T[]) => list[0],
  withChapterWriteSlot: async <T,>(_slot: unknown, write: () => Promise<T>) => write(),
}));
vi.mock("@/lib/story/web-writer", () => ({ webWritesSeries: async () => false }));
afterEach(() => vi.clearAllMocks());

const owner = { id: 2, targetWords: 1000, genre: LIFE_GENRE, channel: "chuyen-doi", autoApprove: false, title: "Truyện" };
const draft = { id: 1, number: 1, title: "Nhà cũ", status: "outline", content: "", factIssues: null };

function useDatabase(): void {
  mocks.database.mockReturnValue({
    select: () => ({ from: (table: unknown) => {
      if (table === series) return { where: async () => [owner] };
      if (table === chapters) return { where: () => ({ orderBy: () => Object.assign(Promise.resolve([draft, { ...draft, id: 2, number: 2 }]), { limit: async () => [] }) }) };
      throw new Error("Unexpected select");
    } }),
    execute: vi.fn().mockResolvedValue([]),
    update: () => ({ set: () => ({ where: vi.fn() }) }),
    insert: () => ({ values: () => ({ onConflictDoUpdate: vi.fn() }) }),
  });
}

it.each([
  [true, 0],
  [false, 1],
])("AC-8, AC-9: công tắc %s thì daily viết %i chương bịa cho kênh Chuyện đời", async (isOn, calls) => {
  useDatabase();
  mocks.switchedOn.mockResolvedValue(isOn);
  mocks.write.mockResolvedValue({ enough: true, words: 1000, openingGate: null });

  await writeFreshLifeStories(1);

  const started = mocks.write.mock.calls.filter(([, mode]) => mode !== "finish");
  expect(started).toHaveLength(calls);
});
