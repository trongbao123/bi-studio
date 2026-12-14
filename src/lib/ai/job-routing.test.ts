import { describe, expect, it } from "vitest";
import { AI_JOB_IDS, jobById } from "./jobs";
import { assertChainAllowed, ChainPolicyError, describeJobChain, JOB_ROUTES_KEY, normalizeJobOverrides, resolveJobChain } from "./job-routing";
import { isMeteredProvider, type Route } from "./routing";

const OPUS: Route = { provider: "claude-cli", model: "opus" };
const SONNET: Route = { provider: "claude-cli", model: "sonnet" };
const CODEX: Route = { provider: "codex-cli", model: "" };
const GEMINI: Route = { provider: "gemini-cli", model: "gemini-4-carbon-medium" };

describe("resolveJobChain", () => {
  it("không ghi đè thì trả chuỗi mặc định của bảng", () => {
    const chain = resolveJobChain("film-editor", {});
    expect(chain.routes).toEqual(jobById("film-editor").chain);
    expect(chain.source).toBe("default");
    expect(chain.warnings).toEqual([]);
  });

  it("ghi đè hợp lệ thắng mặc định", () => {
    const chain = resolveJobChain("seo", { seo: [GEMINI, CODEX] });
    expect(chain.routes).toEqual([GEMINI, CODEX]);
    expect(chain.source).toBe("override");
  });

  it("ghi đè Gemini API được chuyển sang gemini-cli (accountGeminiRoutes)", () => {
    const chain = resolveJobChain("seo", { seo: [{ provider: "gemini", model: "gemini-3.8-flash" }, CODEX] });
    expect(chain.routes).toEqual([{ provider: "gemini-cli", model: "gemini-3.8-flash" }, CODEX]);
  });

  it("ghi đè rỗng rơi về mặc định", () => {
    expect(resolveJobChain("seo", { seo: [] }).routes).toEqual(jobById("seo").chain);
  });

  it("Opus ở việc không allowOpus bị bỏ kèm cảnh báo, route còn lại giữ", () => {
    const chain = resolveJobChain("seo", { seo: [OPUS, CODEX] });
    expect(chain.routes).toEqual([CODEX]);
    expect(chain.source).toBe("override");
    expect(chain.warnings.join(" ")).toMatch(/Opus/);
  });

  it("Opus qua Antigravity (gemini-cli) ở việc không allowOpus cũng bị bỏ", () => {
    const viaGemini: Route = { provider: "gemini-cli", model: "claude-opus-5-5-medium" };
    const chain = resolveJobChain("writer", { writer: [viaGemini, CODEX] });
    expect(chain.routes).toEqual([CODEX]);
    expect(chain.warnings.join(" ")).toMatch(/Opus/);
  });

  it("Opus ở việc allowOpus được giữ", () => {
    expect(resolveJobChain("hook", { hook: [OPUS, CODEX] }).routes).toEqual([OPUS, CODEX]);
  });

  it("claude-cli không ghi model bị bỏ ở mọi việc", () => {
    const chain = resolveJobChain("hook", { hook: [{ provider: "claude-cli", model: "" }, CODEX] });
    expect(chain.routes).toEqual([CODEX]);
  });

  it.each(["anthropic", "openai", "openrouter"] as const)("route trả phí %s bị bỏ kèm cảnh báo", (provider) => {
    const chain = resolveJobChain("seo", { seo: [{ provider, model: "" }, CODEX] });
    expect(chain.routes).toEqual([CODEX]);
    expect(chain.warnings.join(" ")).toMatch(/trả phí/);
  });

  it("mọi route bị bỏ thì về mặc định kèm cảnh báo", () => {
    const chain = resolveJobChain("seo", { seo: [OPUS] });
    expect(chain.routes).toEqual(jobById("seo").chain);
    expect(chain.source).toBe("default");
    expect(chain.warnings.length).toBeGreaterThan(0);
  });

  it("provider ngoài allowedProviders (colorist) bị bỏ ngay ở resolver", () => {
    const chain = resolveJobChain("colorist", { colorist: [CODEX, GEMINI] });
    expect(chain.routes).toEqual([GEMINI]);
    expect(chain.warnings.join(" ")).toMatch(/codex-cli/);
  });

  it("việc local không có route, trả engine", () => {
    const chain = resolveJobChain("voice", { voice: [CODEX] } as never);
    expect(chain.routes).toEqual([]);
    expect(chain.localEngine).toBe("VieNeu-TTS");
  });

  it("thuần: không đổi đầu vào, gọi hai lần cùng kết quả", () => {
    const overrides = { seo: [OPUS, SONNET, CODEX] };
    const frozen = JSON.stringify(overrides);
    expect(resolveJobChain("seo", overrides)).toEqual(resolveJobChain("seo", overrides));
    expect(JSON.stringify(overrides)).toBe(frozen);
  });

  it("film-director và film-editor luôn Astra đầu, không phụ thuộc cửa sổ", () => {
    expect(resolveJobChain("film-editor", {}).routes[0].model).toBe("gpt-6.2-astra");
    expect(resolveJobChain("film-director", {}).routes[0].model).toBe("gpt-6.2-astra");
  });

  it("mọi việc text luôn có chuỗi không rỗng dù ghi đè sai", () => {
    for (const id of AI_JOB_IDS) {
      if (jobById(id).kind !== "text") continue;
      expect(resolveJobChain(id, { [id]: [{ provider: "anthropic", model: "" }] }).routes.length, id).toBeGreaterThan(0);
    }
  });
});

describe("assertChainAllowed", () => {
  it("chế độ lọc trả route hợp lệ và cảnh báo", () => {
    const result = assertChainAllowed("seo", [OPUS, CODEX]);
    expect(result.routes).toEqual([CODEX]);
    expect(result.warnings).toHaveLength(1);
  });

  it("chế độ reject ném ChainPolicyError nêu lý do", () => {
    expect(() => assertChainAllowed("seo", [OPUS, CODEX], "reject")).toThrow(ChainPolicyError);
  });

  it("chế độ reject với chuỗi hợp lệ không ném", () => {
    expect(assertChainAllowed("seo", [CODEX, GEMINI], "reject").routes).toEqual([CODEX, GEMINI]);
  });

  it("việc local không nhận route nào", () => {
    expect(() => assertChainAllowed("voice", [CODEX], "reject")).toThrow(ChainPolicyError);
  });
});

describe("normalizeJobOverrides", () => {
  it("bỏ id lạ, route lạ, chuỗi rỗng; cắt model 80 ký tự", () => {
    const long = "x".repeat(120);
    const result = normalizeJobOverrides({
      seo: [{ provider: "codex-cli", model: long }, { provider: "nope", model: "" }],
      story: [CODEX],
      hook: [],
    });
    expect(result).toEqual({ seo: [{ provider: "codex-cli", model: "x".repeat(80) }] });
  });

  it("đầu vào không phải object trả {}", () => {
    expect(normalizeJobOverrides(null)).toEqual({});
    expect(normalizeJobOverrides("x")).toEqual({});
  });
});

describe("describeJobChain", () => {
  it("nối nhãn ngắn bằng mũi tên", () => {
    expect(describeJobChain("director", {})).toBe("Opus → Astra");
    expect(describeJobChain("seo", { seo: [GEMINI, CODEX] })).toBe("Gemini carbon-medium → Codex");
  });

  it("việc local hiện engine", () => {
    expect(describeJobChain("voice", {})).toBe("VieNeu-TTS");
  });

  it("khớp resolveJobChain (nguồn chung với web)", () => {
    const overrides = { seo: [OPUS, CODEX] };
    expect(describeJobChain("seo", overrides)).toBe("Codex");
  });
});

describe("hằng và chính sách", () => {
  it("khoá lưu override", () => expect(JOB_ROUTES_KEY).toBe("ai_job_routes"));
  it("isMeteredProvider nhận 4 nhà cung cấp trả phí", () => {
    expect(["anthropic", "openai", "gemini", "openrouter"].every((p) => isMeteredProvider(p as never))).toBe(true);
    expect(isMeteredProvider("claude-cli")).toBe(false);
  });
});
