import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QuotaExhaustedError } from "./gemini";
import type { JobOverrides } from "./job-routing";
import type { ProviderId, Route } from "./routing";

vi.mock("@/lib/secrets", () => ({ loadSecrets: vi.fn(async () => undefined), saveSecret: vi.fn() }));

const subscriptionCall = vi.hoisted(() => vi.fn());
const overridesStore = vi.hoisted(() => ({ value: {} as Record<string, unknown[]> }));

vi.mock("./job-routing", async (original) => ({
  ...(await original<typeof import("./job-routing")>()),
  loadJobOverrides: async () => overridesStore.value,
}));

vi.mock("./cli", async (original) => ({
  ...(await original<typeof import("./cli")>()),
  cliReady: () => true,
  CliProvider: class {
    lastModel: string;
    constructor(private kind: string, _key: string, model: string) { this.lastModel = model; }
    generateText(req: unknown) { return subscriptionCall(this.kind, req); }
    generateJson(req: unknown) { return subscriptionCall(this.kind, req); }
  },
}));

const savedEnv = { ...process.env };
const kindsCalled = () => subscriptionCall.mock.calls.map(([kind]) => kind);

beforeEach(() => {
  process.env = { ...savedEnv, CLAUDE_CODE_OAUTH_TOKEN: "c", CODEX_TEXT_AUTH_JSON: "x", GEMINI_OAUTH_CREDS: "g" };
  delete process.env.DATABASE_URL;
  delete process.env.MATON_AGY_BIN;
  overridesStore.value = {};
  subscriptionCall.mockReset().mockImplementation(async (kind: string) => kind);
});

afterEach(() => {
  process.env = { ...savedEnv };
});

const route = (provider: ProviderId, model = ""): Route => ({ provider, model });

describe("RouterProvider theo job", () => {
  it("seo thử đúng thứ tự mặc định [codex, gemini], chuyển sang AI kế khi lỗi thường", async () => {
    const { textProvider } = await import("./index");
    subscriptionCall.mockImplementation(async (kind: string) => {
      if (kind === "codex") throw new Error("lỗi tạm");
      return "G";
    });
    const router = textProvider();
    await expect(router.generateText({ job: "seo", system: "s", prompt: "p" })).resolves.toBe("G");
    expect(kindsCalled()).toEqual(["codex", "gemini"]);
    expect(router.lastModel).toBe("gemini-4-carbon-medium");
  });

  it("thiếu job hoặc job lạ → ném lỗi tiếng Việt nêu id, không gọi provider", async () => {
    const { textProvider } = await import("./index");
    const router = textProvider();
    await expect(router.generateText({ system: "s", prompt: "p" } as never)).rejects.toThrow(/job/i);
    await expect(router.generateText({ job: "story", system: "s", prompt: "p" } as never)).rejects.toThrow(/story/);
    expect(subscriptionCall).not.toHaveBeenCalled();
  });

  it("job local (voice) → ném, không gọi provider", async () => {
    const { textProvider } = await import("./index");
    await expect(textProvider().generateText({ job: "voice", system: "s", prompt: "p" })).rejects.toThrow(/voice/);
    expect(subscriptionCall).not.toHaveBeenCalled();
  });

  it("Claude hết lượt mà chuỗi không có Codex → KHÔNG tự chèn codex gpt-6-luna", async () => {
    const { textProvider } = await import("./index");
    overridesStore.value = { hook: [route("claude-cli", "opus")] };
    subscriptionCall.mockRejectedValue(new QuotaExhaustedError("limit"));
    await expect(textProvider().generateText({ job: "hook", system: "s", prompt: "p" })).rejects.toThrow(QuotaExhaustedError);
    expect(kindsCalled()).toEqual(["claude"]);
  });

  it("mọi route trong chuỗi hết quota → QuotaExhaustedError", async () => {
    const { textProvider } = await import("./index");
    subscriptionCall.mockRejectedValue(new QuotaExhaustedError("hết"));
    await expect(textProvider().generateText({ job: "seo", system: "s", prompt: "p" })).rejects.toThrow(QuotaExhaustedError);
    expect(kindsCalled()).toEqual(["codex", "gemini"]);
  });

  it("ghi đè trong DB thắng mặc định", async () => {
    const { textProvider } = await import("./index");
    overridesStore.value = { seo: [route("gemini-cli", "gemini-4-carbon-medium")] } satisfies JobOverrides;
    await textProvider().generateText({ job: "seo", system: "s", prompt: "p" });
    expect(kindsCalled()).toEqual(["gemini"]);
  });

  it("ghi đè chứa tuyến API trả phí bị bỏ, rơi về mặc định", async () => {
    const { textProvider } = await import("./index");
    overridesStore.value = { seo: [route("anthropic", "claude-opus-5-5")] };
    await textProvider().generateText({ job: "seo", system: "s", prompt: "p" });
    expect(kindsCalled()).toEqual(["codex"]);
  });

  it("route Gemini API cũ dùng AI dự phòng khi chưa đăng nhập Gemini CLI", async () => {
    const { textProvider } = await import("./index");
    delete process.env.GEMINI_OAUTH_CREDS;
    overridesStore.value = { seo: [route("gemini"), route("codex-cli")] };
    await expect(textProvider().generateText({ job: "seo", system: "s", prompt: "p" })).resolves.toBe("codex");
  });

  it("generateJson chuyển nguyên yêu cầu (kèm job) cho provider", async () => {
    const { z } = await import("zod");
    const { textProvider } = await import("./index");
    subscriptionCall.mockResolvedValue({ scene: "ok" });
    const req = { job: "film-editor" as const, system: "d", prompt: "p", schema: z.object({ scene: z.string() }) };
    await expect(textProvider().generateJson(req)).resolves.toEqual({ scene: "ok" });
    expect(subscriptionCall.mock.calls).toEqual([["codex", req]]);
  });

  it("film-editor: cùng một chuỗi Astra → Opus bất kể nội dung cửa sổ", async () => {
    const { textProvider } = await import("./index");
    subscriptionCall.mockRejectedValueOnce(new Error("lỗi")).mockResolvedValueOnce("OPUS");
    await expect(textProvider().generateText({ job: "film-editor", system: "s", prompt: "cửa sổ 7" })).resolves.toBe("OPUS");
    expect(kindsCalled()).toEqual(["codex", "claude"]);
  });

  it("không có AI nào chạy được → lỗi nêu thiếu đăng nhập", async () => {
    const { textProvider } = await import("./index");
    delete process.env.CODEX_TEXT_AUTH_JSON;
    delete process.env.GEMINI_OAUTH_CREDS;
    await expect(textProvider().generateText({ job: "seo", system: "s", prompt: "p" })).rejects.toThrow(/Chưa có AI/);
  });
});

describe("provider trực tiếp", () => {
  it("providerFor gọi được không cần job (chẩn đoán kết nối)", async () => {
    const { providerFor } = await import("./index");
    await expect(providerFor({ provider: "codex-cli", model: "" }).generateText({ system: "s", prompt: "p" })).resolves.toBe("codex");
  });
});
