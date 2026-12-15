import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, it, vi } from "vitest";
import { fixturePlaybook } from "../tests/fixtures/life-meta-playbook";

const { values, run } = vi.hoisted(() => ({
  values: vi.fn(() => ({ onConflictDoUpdate: vi.fn() })),
  run: vi.fn<(task: () => Promise<void>) => void>(),
}));
vi.mock("@/db", () => ({ db: () => ({ insert: () => ({ values }) }) }));
vi.mock("../scripts/prompts-run", () => ({ runScript: run }));
vi.mock("@/lib/prompts/store", async original => ({ ...await original<typeof import("@/lib/prompts/store")>(), loadPromptPack: vi.fn() }));

it("prompts:seed upsert đúng JSON vào key mặc định riêng", async () => {
  const dir = mkdtempSync(join(tmpdir(), "playbook-seed-"));
  try {
    const path = join(dir, "prompts.json");
    writeFileSync(path, "{}");
    vi.stubEnv("BI_PROMPTS_FILE", path);
    vi.stubEnv("BI_LIFE_META_PLAYBOOK_FILE", resolve("tests/fixtures/life-meta-playbook.json"));
    await import("../scripts/prompts-seed");
    await run.mock.calls[0][0]();
    expect(values).toHaveBeenCalledWith([{ key: "life_meta_playbook_default_v1", value: fixturePlaybook }]);
  } finally {
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  }
});
