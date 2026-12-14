import { beforeEach, describe, expect, it, vi } from "vitest";
import { StoryPromptKey } from "@/lib/prompts/enums/StoryPromptKey.enum";
import { clearPromptPack, promptText } from "@/lib/prompts/store";
import { buildFixturePack } from "../../tests/fixtures/prompt-pack";
import { attempt, writeChapterAction } from "./actions";

const mocks = vi.hoisted(() => ({ rows: [] as { key: string; value: unknown }[], writeChapterStep: vi.fn() }));

vi.mock("@/db", () => ({ db: () => ({ select: () => ({ from: () => ({ where: () => Promise.resolve(mocks.rows) }) }) }) }));
vi.mock("@/lib/story/service", async importOriginal => ({ ...(await importOriginal<object>()), writeChapterStep: mocks.writeChapterStep }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn(), updateTag: vi.fn() }));

beforeEach(() => {
  clearPromptPack();
  mocks.rows = Object.entries(buildFixturePack()).map(([key, value]) => ({ key: `prompt:${key}`, value }));
  mocks.writeChapterStep.mockImplementation(async () => ({ text: promptText(StoryPromptKey.StoryContextEmpty) }));
});

describe("server action nạp kho prompt trước khi dựng prompt", () => {
  it("attempt (bọc chung của các action) nạp pack từ DB nên builder prompt không ném", async () => {
    const result = await attempt(async () => promptText(StoryPromptKey.StoryContextEmpty));

    expect(result).toHaveProperty("ok");
  });

  it("writeChapterAction nạp pack trước khi viết chương", async () => {
    const result = await writeChapterAction(1, "full" as never);

    expect(result).not.toHaveProperty("error");
  });
});
