import { expect, it, vi } from "vitest";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";

it("AC-11 elder modules can import before the private prompt pack is loaded", async () => {
  vi.resetModules();
  const store = await import("@/lib/prompts/store");
  store.clearPromptPack();
  try {
    const domain = await import("./life-elder");
    const candidate = await import("./life-elder-candidate");
    expect(domain.lifeElderNarrator).toBeTypeOf("function");
    expect(candidate.generateLifeElderCandidate).toBeTypeOf("function");
    expect(() => domain.lifeElderRule()).toThrow("chưa nạp");
  } finally {
    store.installPromptPack(buildFixturePack());
  }
});
