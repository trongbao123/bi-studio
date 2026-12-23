import { beforeEach, describe, expect, it, vi } from "vitest";
import { QuotaExhaustedError } from "./gemini";

const DISABLED = "Your organization has disabled Claude subscription access for Claude Code · Use an Anthropic API key instead, or ask your admin to enable access";
const QUOTA = "You've hit your session limit · resets 3pm";
const EXPIRED = "OAuth token has expired. Please log in";

/** Kết quả giả theo từng token và danh sách token CLI đã nhận. */
const { state } = vi.hoisted(() => ({ state: { errors: {} as Record<string, string>, seen: [] as string[] } }));

vi.mock("./studio-pause", () => ({ waitForStudioAi: async () => {} }));
vi.mock("./usage", () => ({ recordUsage: async () => {} }));
vi.mock("./cli-process", () => ({
  runTextCli: async (cmd: { env: Record<string, string> }) => {
    const token = cmd.env.CLAUDE_CODE_OAUTH_TOKEN;
    state.seen.push(token);
    const failure = state.errors[token];
    const stdout = failure ? JSON.stringify({ is_error: true, result: failure }) : JSON.stringify({ subtype: "success", result: `từ ${token}` });
    return { code: failure ? 1 : 0, signal: null, elapsedMs: 1, timedOut: false, stdout, stderr: "" };
  },
}));

const request = { system: "s", prompt: "p" };

/** Provider mới với danh sách tài khoản hỏng được xoá theo module. */
async function provider() {
  const { CliProvider } = await import("./cli");
  return new CliProvider("claude", "chinh", "opus");
}

beforeEach(() => {
  state.errors = {};
  state.seen = [];
  vi.stubEnv("CLAUDE_CODE_OAUTH_TOKEN_2", "phu-2");
  vi.stubEnv("CLAUDE_CODE_OAUTH_TOKEN_3", "phu-3");
  vi.resetModules();
});

describe("CLAUDE-ACC-FALLBACK: lỗi riêng của một tài khoản thì thử tài khoản kế", () => {
  it("AC-1 hai tài khoản phụ bị tắt quyền thì tài khoản chính trả lời", async () => {
    state.errors = { "phu-2": DISABLED, "phu-3": DISABLED };
    const claude = await provider();
    expect(await claude.generateText(request)).toBe("từ chinh");
    expect(state.seen).toEqual(["phu-2", "phu-3", "chinh"]);
  });

  it("AC-1 đăng nhập hết hạn cũng chuyển tài khoản", async () => {
    state.errors = { "phu-2": EXPIRED };
    const claude = await provider();
    expect(await claude.generateText(request)).toBe("từ phu-3");
  });

  it("AC-2 lượt sau trong cùng tiến trình đi thẳng tài khoản còn dùng được", async () => {
    state.errors = { "phu-2": DISABLED, "phu-3": DISABLED };
    const claude = await provider();
    await claude.generateText(request);
    state.seen = [];
    await claude.generateText(request);
    expect(state.seen).toEqual(["chinh"]);
  });

  it("AC-3 mọi tài khoản bị tắt quyền thì giữ lý do thật, kể cả ở lượt gọi sau", async () => {
    state.errors = { "phu-2": DISABLED, "phu-3": DISABLED, chinh: DISABLED };
    const claude = await provider();
    for (const attempt of [1, 2]) {
      const error = await claude.generateText(request).catch((failure: unknown) => failure);
      expect(error, `lượt ${attempt}`).toHaveProperty("message", expect.stringContaining("disabled Claude subscription access"));
      expect((error as Error).name).not.toBe("QuotaExhaustedError");
    }
    expect(state.seen).toHaveLength(3);
  });

  it("AC-3 còn tài khoản chỉ hết lượt thì báo hết lượt để việc về hàng đợi", async () => {
    state.errors = { "phu-2": QUOTA, "phu-3": DISABLED, chinh: DISABLED };
    const claude = await provider();
    const { QuotaExhaustedError: FreshQuotaError } = await import("./gemini");
    await expect(claude.generateText(request)).rejects.toBeInstanceOf(FreshQuotaError);
  });

  it("AC-4 lỗi không thuộc về tài khoản thì ném ngay, không đốt tài khoản kế", async () => {
    state.errors = { "phu-2": "Prompt quá dài" };
    const claude = await provider();
    await expect(claude.generateText(request)).rejects.toThrow("Prompt quá dài");
    expect(state.seen).toEqual(["phu-2"]);
  });

  it("AC-4 chứng chỉ mạng hết hạn không loại tài khoản", async () => {
    state.errors = { "phu-2": "SSL certificate has expired" };
    const claude = await provider();
    await expect(claude.generateText(request)).rejects.toThrow("SSL certificate has expired");
    expect(state.seen).toEqual(["phu-2"]);
  });

  it.each(["OAuth token revoked · Please run /login", "OAuth token has been revoked"])("AC-1 token bị thu hồi (%s) thì chuyển tài khoản", async (revoked) => {
    state.errors = { "phu-2": revoked };
    const claude = await provider();
    expect(await claude.generateText(request)).toBe("từ phu-3");
  });

  it("AC-2 lượt chạy song song không thử lại tài khoản mà lượt khác vừa đánh dấu hỏng", async () => {
    const { generateWithClaudeAccounts } = await import("./claude-accounts");
    const { AccountUnavailableError } = await import("./cli-output");
    const slowSeen: string[] = [];
    const slowGate = Promise.withResolvers<void>();
    const slow = generateWithClaudeAccounts("chinh", async (account) => {
      slowSeen.push(account);
      await slowGate.promise;
      if (account !== "chinh") throw new AccountUnavailableError("hỏng");
      return account;
    });
    await generateWithClaudeAccounts("chinh", async (account) => {
      if (account !== "chinh") throw new AccountUnavailableError("hỏng");
      return account;
    });
    slowGate.resolve();
    expect(await slow).toBe("chinh");
    expect(slowSeen).toEqual(["phu-2", "chinh"]);
  });

  it("AC-6 log chuyển tài khoản không in nội dung lỗi vì lỗi có thể lặp lại yêu cầu riêng tư", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    state.errors = { "phu-2": `${DISABLED} NỘI DUNG RIÊNG TƯ` };
    const claude = await provider();
    await claude.generateText(request);
    const logged = warn.mock.calls.flat().join(" ");
    warn.mockRestore();
    expect(logged).toContain("tài khoản 1/3");
    expect(logged).not.toContain("RIÊNG TƯ");
  });
});

describe("CLAUDE-ACC-FALLBACK: log CLI nêu lý do thật", () => {
  const banner = ["WARNING: proceeding, even though we could not create PATH aliases", "OpenAI Codex v0.166.0", "--------"];
  const failure = { code: 1, signal: null, elapsedMs: 4_000, timedOut: false, stdout: "", prompt: "PROMPT BÍ MẬT RẤT DÀI" };

  it("AC-5 có dòng ERROR thì nêu dòng đó thay cho dòng cảnh báo đầu log", async () => {
    const { classifyRun } = await import("./cli-output");
    const stderr = [...banner, "ERROR: The requested model is not supported"].join("\n");
    const error = classifyRun("codex", { ...failure, stderr });
    expect(error.message).toContain("The requested model is not supported");
    expect(error.message).not.toContain("PATH aliases");
  });

  it("AC-5 bỏ các dòng đang nối lại để lộ dòng lỗi cuối", async () => {
    const { classifyRun } = await import("./cli-output");
    const reconnecting = [1, 2, 3, 4, 5].map((attempt) => `ERROR: Reconnecting... ${attempt}/5`);
    const stderr = [...banner, ...reconnecting, "ERROR: stream disconnected before completion"].join("\n");
    const error = classifyRun("codex", { ...failure, stderr });
    expect(error.message).toContain("stream disconnected before completion");
    expect(error.message).not.toContain("Reconnecting");
  });

  it("AC-5 token bị thu hồi thì báo cần đăng nhập lại", async () => {
    const { classifyRun } = await import("./cli-output");
    const stderr = [...banner, "ERROR: Your access token could not be refreshed because your refresh token was revoked. Please log out and sign in again."].join("\n");
    const error = classifyRun("codex", { ...failure, stderr });
    expect(error.message).toContain("đăng nhập hết hạn");
    expect(error).not.toBeInstanceOf(QuotaExhaustedError);
  });
});
