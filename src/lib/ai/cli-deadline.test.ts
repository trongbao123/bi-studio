import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { CliProvider } from "./cli";

vi.mock("./studio-pause", () => ({ waitForStudioAi: async () => {} }));
vi.mock("./usage", () => ({ recordUsage: vi.fn() }));

/** Fixture CLI là shell script POSIX (#!/bin/sh, /bin/sleep) nên chỉ chạy được ngoài Windows; CI Linux vẫn chạy. */
const isPosixShellAvailable = process.platform !== "win32";

it.runIf(isPosixShellAvailable)("AC-2 kills an active text CLI and preserves the generation deadline reason", async () => {
  const directory = await mkdtemp(join(tmpdir(), "cli-deadline-"));
  const binary = join(directory, "fixture");
  const started = join(directory, "pid");
  const controller = new AbortController();
  try {
    await writeFile(binary, `#!/bin/sh\necho $$ > "${started}"\nexec /bin/sleep 2\n`, { mode: 0o700 });
    vi.stubEnv("MATON_AGY_BIN", binary);
    const request = { system: "", prompt: "", signal: controller.signal };
    const done = new CliProvider("gemini", "fixture", "").generateText(request);
    const pid = await vi.waitFor(async () => {
      const pid = Number(await readFile(started, "utf8"));
      expect(pid).toBeGreaterThan(0);
      return pid;
    });
    const deadline = new Error("rewrite deadline");
    controller.abort(deadline);
    await expect(done).rejects.toBe(deadline);
    expect(() => process.kill(pid, 0)).toThrow();
  } finally {
    vi.unstubAllEnvs();
    await rm(directory, { recursive: true, force: true });
  }
});
