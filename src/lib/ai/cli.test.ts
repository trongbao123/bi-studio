import { afterEach, describe, expect, it } from "vitest";
import { cliReady, buildAntigravityCommand, ANTIGRAVITY_ARGV_PROMPT_MAX_BYTES, resetExhaustedGemini, markExhaustedGemini, isGeminiExhausted, buildCommand, classify, extractJson, lastJson, parseOutput, attachFileReference } from "./cli";
import { QuotaExhaustedError } from "./gemini";
import { CliProvider } from "./cli";

const o = { home: "/tmp/h", model: "", system: "SYS", prompt: "PROMPT", cheap: false };
const saved = { ...process.env };
afterEach(() => {
  process.env = { ...saved };
});

describe("buildCommand", () => {
  it("passes the configured Google project to the Gemini OAuth process", () => {
    process.env.GOOGLE_CLOUD_PROJECT = "render-project";
    expect(buildCommand("gemini", o).env.GOOGLE_CLOUD_PROJECT).toBe("render-project");
    expect(buildCommand("codex", o).env.GOOGLE_CLOUD_PROJECT).toBeUndefined();
  });
  it("không bao giờ đưa API key / secret khác vào CLI (để dùng gói, không tốn credit)", () => {
    Object.assign(process.env, { ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: "b", GEMINI_API_KEY: "c", DATABASE_URL: "d", SECRETS_KEY: "e", PATH: "/usr/bin" });
    for (const kind of ["claude", "codex", "gemini"] as const) {
      const env = buildCommand(kind, o).env;
      for (const k of ["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "DATABASE_URL", "SECRETS_KEY"]) expect(env[k]).toBeUndefined();
      expect(env.PATH).toBe("/usr/bin");
      expect(env.HOME).toBe("/tmp/h");
    }
  });
  it("claude: JSON, tắt công cụ, system prompt riêng, prompt qua stdin", () => {
    const c = buildCommand("claude", { ...o, model: "opus" });
    expect(c.args).toEqual(expect.arrayContaining(["-p", "--output-format", "json", "--tools", "", "--system-prompt", "SYS", "--model", "opus"]));
    expect(c.stdin).toBe("PROMPT");
  });
  it("codex: sandbox read-only, ghi câu trả lời ra file, ghép system vào đầu", () => {
    const c = buildCommand("codex", { ...o, cheap: true });
    expect(c.args).toEqual(expect.arrayContaining(["exec", "--sandbox", "read-only", "-o", c.outFile!, "-"]));
    expect(c.args).toContain('model_reasoning_effort="low"');
    expect(c.args).not.toContain("-m");
    expect(c.stdin.startsWith("SYS")).toBe(true);
    expect(c.env.CODEX_HOME).toContain(".codex");
  });
  it("gemini: đăng nhập Google, thay system prompt, JSON", () => {
    const c = buildCommand("gemini", o);
    expect(c.args).toEqual(expect.arrayContaining(["-o", "json", "--skip-trust"]));
    expect(c.env).toMatchObject({ GOOGLE_GENAI_USE_GCA: "true", GEMINI_DEFAULT_AUTH_TYPE: "oauth-personal", GEMINI_FORCE_FILE_STORAGE: "true", GEMINI_CLI_HOME: "/tmp/h" });
    expect(c.env.GEMINI_SYSTEM_MD).toContain("system.md");
  });
});

describe("buildCommand codex --json (cờ CODEX_JSON_USAGE, mặc định TẮT)", () => {
  const input = { home: "/tmp/h", model: "", system: "s", prompt: "p", cheap: false };

  it("mặc định không có --json", () => {
    expect(buildCommand("codex", input).args).not.toContain("--json");
  });

  it("bật cờ → thêm --json nhưng vẫn lấy câu trả lời từ -o", () => {
    const previous = process.env.CODEX_JSON_USAGE;
    process.env.CODEX_JSON_USAGE = "1";
    try {
      const command = buildCommand("codex", input);
      expect(command.args).toContain("--json");
      expect(command.args).toContain("-o");
      expect(command.outFile).toBeTruthy();
    } finally {
      if (previous === undefined) delete process.env.CODEX_JSON_USAGE;
      else process.env.CODEX_JSON_USAGE = previous;
    }
  });
});

describe("attachFileReference", () => {
  it("gửi toàn bộ ảnh vào Gemini CLI theo đúng thứ tự", () => {
    const files = ["media-0.jpg", "media-1.jpg"];
    expect(attachFileReference("gemini", "Chấm màu", files)).toBe("@media-0.jpg\n@media-1.jpg\n\nChấm màu");
    expect(attachFileReference("claude", "Chấm màu", files)).toBe("Chấm màu");
  });
  it("gemini-cli nhận file bằng tham chiếu @<path> trước prompt", () => {
    expect(attachFileReference("gemini", "Chấm video", "/tmp/proxy.mp4")).toBe("@/tmp/proxy.mp4\n\nChấm video");
  });
  it("không có file hoặc CLI khác (claude/codex không đọc video) → giữ prompt như cũ", () => {
    expect(attachFileReference("gemini", "Chấm video")).toBe("Chấm video");
    expect(attachFileReference("claude", "Chấm video", "/tmp/proxy.mp4")).toBe("Chấm video");
    expect(attachFileReference("codex", "Chấm video", "/tmp/proxy.mp4")).toBe("Chấm video");
  });
});

describe("parseOutput", () => {
  it("claude thành công / lỗi hết lượt", () => {
    const ok = JSON.stringify({ type: "result", subtype: "success", is_error: false, result: "Xin chào", modelUsage: { "claude-opus-5-5": {} } });
    expect(parseOutput("claude", `cảnh báo gì đó\n${ok}`)).toEqual({ text: "Xin chào", model: "claude-opus-5-5" });
    const lim = JSON.stringify({ type: "result", subtype: "success", is_error: true, result: "Claude AI usage limit reached" });
    expect(() => parseOutput("claude", lim)).toThrow(QuotaExhaustedError);
  });
  it("gemini thành công / lỗi", () => {
    expect(parseOutput("gemini", JSON.stringify({ response: "Hi", stats: { models: { "gemini-3-pro": {} } } }))).toEqual({ text: "Hi", model: "gemini-3-pro" });
    expect(() => parseOutput("gemini", JSON.stringify({ error: { message: "Quota exceeded" } }))).toThrow(QuotaExhaustedError);
  });
  it("codex đọc file câu trả lời", () => {
    expect(parseOutput("codex", "", "  Kết quả \n")).toEqual({ text: "Kết quả" });
    expect(() => parseOutput("codex", "boom", "")).toThrow();
  });
});

describe("classify", () => {
  it("preserves the Gemini project error before a long CLI stack", () => {
    const stack = "\n    at _doSetupUser (file:///cli/bundle.js:123:4)".repeat(30);
    expect(classify("gemini", "ProjectIdError: set GOOGLE_CLOUD_PROJECT" + stack).message).toContain("GOOGLE_CLOUD_PROJECT");
  });
  it("phân biệt hết lượt / hết đăng nhập", () => {
    expect(classify("codex", "You've hit your usage limit")).toBeInstanceOf(QuotaExhaustedError);
    expect(classify("claude", "You've hit your session limit · resets 3pm")).toBeInstanceOf(QuotaExhaustedError);
    const auth = classify("gemini", "401 Unauthorized");
    expect(auth).not.toBeInstanceOf(QuotaExhaustedError);
    expect(auth.message).toContain("ai-login.mjs gemini");
  });
});

describe("extractJson / lastJson", () => {
  it("bỏ ```json``` và chữ thừa", () => {
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('Đây: {"a":{"b":2}} nhé')).toEqual({ a: { b: 2 } });
    expect(() => extractJson("không có")).toThrow();
  });
  it("lastJson lấy object cuối", () => {
    expect(lastJson('log\n{"x":1}')).toEqual({ x: 1 });
    expect(lastJson("rỗng")).toBeNull();
  });
});


it("Antigravity dùng phiên runner và không nhận API key hay mật khẩu DB", () => {
  Object.assign(process.env, { GEMINI_API_KEY: "api-key", DB_URL: "db-url" });
  const command = buildAntigravityCommand({ binary: "/runner/agy", model: "", system: "QC", prompt: "@media-0.mp4" });
  expect(command.bin).toBe("/runner/agy");
  expect(command.args).toContain("QC\n\n@media-0.mp4");
  expect(command.args).toContain("plan");
  expect(command.args).not.toContain("--dangerously-skip-permissions");
  expect(command.env.GEMINI_API_KEY).toBeUndefined();
  expect(command.env.DB_URL).toBeUndefined();
});

it("admits an explicitly configured native Gemini account on Windows", () => {
  const platform = Object.getOwnPropertyDescriptor(process, "platform")!;
  try {
    Object.defineProperty(process, "platform", { ...platform, value: "win32" });
    process.env.MATON_AGY_BIN = process.execPath;
    expect(cliReady("gemini")).toBe(true);
    expect(cliReady("codex")).toBe(false);
    delete process.env.MATON_AGY_BIN;
    expect(cliReady("gemini")).toBe(false);
  } finally {
    Object.defineProperty(process, "platform", platform);
  }
});

describe("claudeCredentials — 2 tài khoản Claude", () => {
  it("chỉ tài khoản chính khi không có token thứ 2 hoặc trùng", async () => {
    const { claudeCredentials } = await import("./cli");
    expect(claudeCredentials("a", {})).toEqual(["a"]);
    expect(claudeCredentials("a", { CLAUDE_CODE_OAUTH_TOKEN_2: "a" })).toEqual(["a"]);
  });
  it("acc phụ (_2, _3) dùng trước, tài khoản chính cuối — tận dụng acc sắp huỷ", async () => {
    const { claudeCredentials } = await import("./cli");
    expect(claudeCredentials("a", { CLAUDE_CODE_OAUTH_TOKEN_2: " b " })).toEqual(["b", "a"]);
    expect(claudeCredentials("a", { CLAUDE_CODE_OAUTH_TOKEN_2: "b", CLAUDE_CODE_OAUTH_TOKEN_3: "c" })).toEqual(["b", "c", "a"]);
  });
  it("bỏ token rỗng và trùng", async () => {
    const { claudeCredentials } = await import("./cli");
    expect(claudeCredentials("a", { CLAUDE_CODE_OAUTH_TOKEN_2: "", CLAUDE_CODE_OAUTH_TOKEN_3: "a" })).toEqual(["a"]);
    expect(claudeCredentials("a", { CLAUDE_CODE_OAUTH_TOKEN_2: "b", CLAUDE_CODE_OAUTH_TOKEN_3: "b" })).toEqual(["b", "a"]);
  });
});

describe("LIFE-GEMINI-ARGS: prompt dài không đi qua argv", () => {
  const long = "x".repeat(200_000);

  it("Antigravity: prompt > 200KB đi qua file, argv không chứa prompt", () => {
    const command = buildAntigravityCommand({ binary: "/runner/agy", model: "", system: "SYS", prompt: long });
    expect(command.args.join("").length).toBeLessThan(ANTIGRAVITY_ARGV_PROMPT_MAX_BYTES);
    expect(command.args.some((arg) => arg.includes("xxxxxxxxxx"))).toBe(false);
    expect(command.workFiles).toHaveLength(1);
    expect(command.workFiles?.[0].content).toBe(`SYS\n\n${long}`);
    expect(command.args.join(" ")).toContain(`@${command.workFiles?.[0].name}`);
  });

  it("Antigravity: prompt ngắn vẫn truyền qua -p như cũ", () => {
    const command = buildAntigravityCommand({ binary: "/runner/agy", model: "", system: "SYS", prompt: "ngắn" });
    expect(command.args).toContain("SYS\n\nngắn");
    expect(command.workFiles).toBeUndefined();
  });

  it("Gemini CLI, Claude, Codex: prompt dài nằm ở stdin, không ở argv (trừ system của Claude)", () => {
    for (const kind of ["gemini", "codex"] as const) {
      const command = buildCommand(kind, { ...o, prompt: long });
      expect(command.args.some((arg) => arg.length > 1000)).toBe(false);
      expect(command.stdin).toContain(long);
    }
    expect(buildCommand("claude", { ...o, prompt: long }).stdin).toBe(long);
  });
});

describe("LIFE-GEMINI-ARGS: Gemini hết lượt nhớ cho cả lượt chạy", () => {
  afterEach(() => resetExhaustedGemini());

  it("đánh dấu theo model, model khác không bị ảnh hưởng", () => {
    expect(isGeminiExhausted("m1")).toBe(false);
    markExhaustedGemini("m1");
    expect(isGeminiExhausted("m1")).toBe(true);
    expect(isGeminiExhausted("m2")).toBe(false);
  });
});

describe("LIFE-GEMINI-ARGS: CliProvider bỏ qua model Gemini đã hết lượt", () => {
  afterEach(() => resetExhaustedGemini());

  it("ném QuotaExhaustedError ngay, không dựng thư mục tạm hay spawn", async () => {
    markExhaustedGemini("gem-x");
    await expect(new CliProvider("gemini", "cred", "gem-x").generateText({ system: "s", prompt: "p" })).rejects.toBeInstanceOf(QuotaExhaustedError);
  });
});

describe("Antigravity đổi tên model Gemini đã bị bỏ", () => {
  it.each([
    ["gemini-4-carbon-medium", "gemini-helium-medium"],
    ["gemini-4-neon-high", "gemini-helium-high"],
  ])("tuyến lưu %s thì agy được gọi với %s (agy báo 'model not recognized' với tên cũ)", (retired, current) => {
    const command = buildAntigravityCommand({ binary: "/runner/agy", model: retired, system: "S", prompt: "P" });
    const modelIndex = command.args.indexOf("--model");

    expect(command.args[modelIndex + 1]).toBe(current);
  });

  it("model còn dùng được thì giữ nguyên", () => {
    const command = buildAntigravityCommand({ binary: "/runner/agy", model: "gemini-4-hydrogen-high", system: "S", prompt: "P" });

    expect(command.args).toContain("gemini-4-hydrogen-high");
  });
});
