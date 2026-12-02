import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QuotaExhaustedError } from "./gemini";

let anthropicBehavior: () => Promise<string> = async () => "A";
let openaiBehavior: () => Promise<string> = async () => "B";

vi.mock("./anthropic", () => ({
  AnthropicProvider: class {
    readonly name = "anthropic";
    lastModel?: string;
    constructor(
      _apiKey: string,
      private readonly model: string,
    ) {}
    async generateText() {
      const out = await anthropicBehavior();
      this.lastModel = this.model;
      return out;
    }
    generateJson() {
      return this.generateText();
    }
  },
}));

vi.mock("./openai", () => ({
  OpenAIProvider: class {
    readonly name = "openai";
    lastModel?: string;
    constructor(
      _apiKey: string,
      private readonly model: string,
    ) {}
    async generateText() {
      const out = await openaiBehavior();
      this.lastModel = this.model;
      return out;
    }
    generateJson() {
      return this.generateText();
    }
  },
}));

vi.mock("@/lib/secrets", () => ({ loadSecrets: vi.fn(async () => undefined), saveSecret: vi.fn() }));

const savedEnv = { ...process.env };

beforeEach(() => {
  process.env = { ...savedEnv, ANTHROPIC_API_KEY: "a-key", OPENAI_API_KEY: "b-key" };
  delete process.env.DATABASE_URL;
  anthropicBehavior = async () => "A";
  openaiBehavior = async () => "B";
});

afterEach(() => {
  process.env = { ...savedEnv };
});

describe("RouterProvider routes", () => {
  it("AI đầu lỗi thường → chuyển AI kế tiếp trong routes, lastModel = model AI đã chạy", async () => {
    const { textProvider } = await import("./index");
    anthropicBehavior = async () => {
      throw new Error("lỗi tạm");
    };
    const router = textProvider();
    const out = await router.generateText({
      system: "s",
      prompt: "p",
      routes: [
        { provider: "anthropic", model: "model-a" },
        { provider: "openai", model: "model-b" },
      ],
    });
    expect(out).toBe("B");
    expect(router.lastModel).toBe("model-b");
  });

  it("mọi AI trong routes đều hết quota → ném QuotaExhaustedError", async () => {
    const { textProvider } = await import("./index");
    anthropicBehavior = async () => {
      throw new QuotaExhaustedError("hết lượt A");
    };
    openaiBehavior = async () => {
      throw new QuotaExhaustedError("hết lượt B");
    };
    const router = textProvider();
    await expect(
      router.generateText({
        system: "s",
        prompt: "p",
        routes: [
          { provider: "anthropic", model: "model-a" },
          { provider: "openai", model: "model-b" },
        ],
      }),
    ).rejects.toThrow(QuotaExhaustedError);
  });

  it("không có routes → vẫn chọn AI theo task như cũ", async () => {
    const { textProvider } = await import("./index");
    const router = textProvider();
    const out = await router.generateText({ system: "s", prompt: "p" });
    expect(["A", "B"]).toContain(out);
  });
});

it("route Gemini API cũ dùng AI dự phòng khi chưa đăng nhập CLI, dù có API key", async () => {
  process.env.GEMINI_API_KEY = "legacy-key";
  delete process.env.GEMINI_OAUTH_CREDS;
  delete process.env.MATON_AGY_BIN;
  const { textProvider } = await import("./index");
  await expect(textProvider().generateText({
    system: "s", prompt: "p",
    routes: [{ provider: "gemini", model: "" }, { provider: "anthropic", model: "model-a" }],
  })).resolves.toBe("A");
});
