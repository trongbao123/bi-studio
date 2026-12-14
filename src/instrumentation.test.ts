import { beforeEach, describe, expect, it, vi } from "vitest";
import { StoryPromptKey } from "@/lib/prompts/enums/StoryPromptKey.enum";
import { clearPromptPack, promptText } from "@/lib/prompts/store";
import { buildFixturePack } from "../tests/fixtures/prompt-pack";
import { register } from "./instrumentation";

const mocks = vi.hoisted(() => ({ rows: [] as { key: string; value: unknown }[] }));

vi.mock("@/db", () => ({ db: () => ({ select: () => ({ from: () => ({ where: () => Promise.resolve(mocks.rows) }) }) }) }));

beforeEach(() => {
  clearPromptPack();
  mocks.rows = Object.entries(buildFixturePack()).map(([key, value]) => ({ key: `prompt:${key}`, value }));
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
});

describe("instrumentation Next", () => {
  it("register nạp kho prompt khi server khởi động (page/route dựng prompt không cần gọi tay)", async () => {
    await register();

    expect(promptText(StoryPromptKey.StoryContextEmpty)).toContain(StoryPromptKey.StoryContextEmpty);
  });
});
