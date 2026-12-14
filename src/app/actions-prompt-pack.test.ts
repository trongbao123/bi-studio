import { beforeEach, describe, expect, it, vi } from "vitest";
import { StoryPromptKey } from "@/lib/prompts/enums/StoryPromptKey.enum";
import { buildFixturePack } from "../../tests/fixtures/prompt-pack";

const mocks = vi.hoisted(() => ({ rows: [] as { key: string; value: unknown }[], writeChapterStep: vi.fn() }));

vi.mock("@/db", () => ({ db: () => ({ select: () => ({ from: () => ({ where: () => Promise.resolve(mocks.rows) }) }) }) }));
vi.mock("@/lib/story/service", async importOriginal => ({ ...(await importOriginal<object>()), writeChapterStep: mocks.writeChapterStep }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn(), updateTag: vi.fn() }));

/** Nạp lại module sau `resetModules` để store dùng DB đã mock (setup toàn cục đã nạp bản thật). */
async function freshModules() {
  vi.resetModules();
  const store = await import("@/lib/prompts/store");
  const actions = await import("./actions");
  store.clearPromptPack();

  return { promptText: store.promptText, attempt: actions.attempt, writeChapterAction: actions.writeChapterAction };
}

beforeEach(() => {
  mocks.rows = Object.entries(buildFixturePack()).map(([key, value]) => ({ key: `prompt:${key}`, value }));
});

describe("server action nạp kho prompt trước khi dựng prompt", () => {
  it("attempt (bọc chung của các action) nạp pack từ DB nên builder prompt không ném", async () => {
    const { attempt, promptText } = await freshModules();
    const result = await attempt(async () => promptText(StoryPromptKey.StoryContextEmpty));

    expect(result).toHaveProperty("ok");
  });

  it("writeChapterAction nạp pack trước khi viết chương", async () => {
    const { writeChapterAction, promptText } = await freshModules();
    mocks.writeChapterStep.mockImplementation(async () => ({ text: promptText(StoryPromptKey.StoryContextEmpty) }));
    const result = await writeChapterAction(1, "full" as never);

    expect(result).not.toHaveProperty("error");
  });
});
