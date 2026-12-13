import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { JobOverrides } from "./job-routing";
import { resolveJobChain } from "./job-routing";
import type { AiJobId } from "./jobs";
import type { Route } from "./routing";

vi.mock("@/lib/secrets", () => ({ loadSecrets: vi.fn(async () => undefined), saveSecret: vi.fn() }));

const calls = vi.hoisted(() => ({ order: [] as string[] }));
const store = vi.hoisted(() => ({ overrides: {} as Record<string, unknown[]> }));

vi.mock("./job-routing", async (original) => ({ ...(await original<typeof import("./job-routing")>()), loadJobOverrides: async () => store.overrides }));
vi.mock("./cli", async (original) => ({
  ...(await original<typeof import("./cli")>()),
  cliReady: () => true,
  CliProvider: class {
    lastModel: string;
    constructor(private kind: string, _key: string, private model: string) { this.lastModel = model; }
    async generateText(): Promise<string> {
      calls.order.push(`${this.kind}-cli:${this.model}`);
      throw new Error("thử tuyến kế");
    }
  },
}));

const savedEnv = { ...process.env };
const CODEX: Route = { provider: "codex-cli", model: "" };
const GEMINI: Route = { provider: "gemini-cli", model: "gemini-4-carbon-medium" };

const OVERRIDE_SETS: JobOverrides[] = [
  {},
  { seo: [GEMINI, CODEX] },
  { writer: [CODEX] },
  { "film-editor": [{ provider: "claude-cli", model: "opus" } satisfies Route, CODEX] },
  { director: [{ provider: "openrouter", model: "x" } satisfies Route, CODEX], "script-doctor": [GEMINI] },
];
const JOBS: AiJobId[] = ["seo", "writer", "film-editor", "director", "script-doctor", "producer", "colorist"];

beforeEach(() => {
  process.env = { ...savedEnv, CLAUDE_CODE_OAUTH_TOKEN: "c", CODEX_TEXT_AUTH_JSON: "x", GEMINI_OAUTH_CREDS: "g" };
  delete process.env.DATABASE_URL;
  delete process.env.MATON_AGY_BIN;
  calls.order.length = 0;
});
afterEach(() => { process.env = { ...savedEnv }; });

describe("chuỗi web == chuỗi RouterProvider thật chạy (AC-7)", () => {
  it.each(OVERRIDE_SETS.map((overrides, index) => [index, overrides] as const))("bộ ghi đè %i: thứ tự tuyến router thử khớp resolveJobChain", async (_index, overrides) => {
    const { textProvider } = await import("./index");
    for (const job of JOBS) {
      store.overrides = overrides as Record<string, unknown[]>;
      calls.order.length = 0;
      await expect(textProvider().generateText({ job, system: "s", prompt: "p" })).rejects.toThrow();
      const webChain = resolveJobChain(job, overrides).routes.map((route) => `${route.provider}:${route.model}`);
      expect(calls.order).toEqual(webChain);
    }
  });
});
