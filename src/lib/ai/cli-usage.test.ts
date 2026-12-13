import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { classifyCodexJsonFailure, collectCliUsage, extractCliUsage, reportCliUsage } from "./cli-usage";
import { QuotaExhaustedError } from "./gemini";

const fixture = (name: string) => readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), "utf8");

describe("extractCliUsage", () => {
  it("claude: token vào gồm cả cache, token ra, chi phí từ total_cost_usd", () => {
    expect(extractCliUsage("claude", fixture("claude-success-docs.json"))).toEqual({ tokensIn: 1420, tokensOut: 45, costUsd: 0.01234 });
  });

  it("gemini (-o json): cộng token prompt/candidates của mọi model, không có chi phí", () => {
    expect(extractCliUsage("gemini", fixture("gemini-success-docs.json"))).toEqual({ tokensIn: 150, tokensOut: 30, costUsd: null });
  });

  it("codex --json: lấy usage của sự kiện turn.completed cuối", () => {
    expect(extractCliUsage("codex", fixture("codex-completed-docs.jsonl"))).toEqual({ tokensIn: 2400, tokensOut: 90, costUsd: null });
  });

  it("codex lượt hết lượt (không có turn.completed) → null, không 0", () => {
    expect(extractCliUsage("codex", fixture("codex-quota-real.jsonl"))).toBeNull();
  });

  it("Antigravity (stdout chữ thuần) → null", () => {
    expect(extractCliUsage("antigravity", "Câu trả lời thuần chữ")).toBeNull();
  });

  it("JSON hỏng hoặc thiếu trường usage → null, không ném", () => {
    expect(extractCliUsage("claude", "{không phải json")).toBeNull();
    expect(extractCliUsage("claude", JSON.stringify({ type: "result", subtype: "success", result: "ok" }))).toBeNull();
    expect(extractCliUsage("gemini", JSON.stringify({ response: "ok" }))).toBeNull();
    expect(extractCliUsage("codex", "")).toBeNull();
  });
});

describe("classifyCodexJsonFailure — nhận diện lỗi từ luồng sự kiện JSON của codex exec --json", () => {
  it("mẫu thật hết lượt gói → QuotaExhaustedError", () => {
    expect(classifyCodexJsonFailure(fixture("codex-quota-real.jsonl"), "")).toBeInstanceOf(QuotaExhaustedError);
  });

  it("chữ 'usage limit' bị escape trong JSON và nằm trước 2.000 ký tự nhiễu vẫn nhận ra hết lượt", () => {
    const noise = Array.from({ length: 40 }, (_, index) => JSON.stringify({ type: "error", message: `Reconnecting... ${index}/5 (đang nối lại, mạng chập chờn, chờ thêm)` })).join("\n");
    const escaped = '{"type":"error","message":"You\\u2019ve hit your \\u0075sage limit. try again later"}';
    const error = classifyCodexJsonFailure(`${escaped}\n${noise}`, "stderr rất dài ".repeat(60));
    expect(error).toBeInstanceOf(QuotaExhaustedError);
  });

  it("mẫu thật 401 → lỗi đăng nhập hết hạn, không phải hết lượt", () => {
    const error = classifyCodexJsonFailure(fixture("codex-auth401-real.jsonl"), "");
    expect(error).not.toBeInstanceOf(QuotaExhaustedError);
    expect(error.message).toContain("đăng nhập hết hạn");
  });

  it("lời nhắc (prompt) lặp trong stderr nhắc tới 'quota' không bị nhận nhầm khi sự kiện không báo hết lượt", () => {
    const error = classifyCodexJsonFailure('{"type":"error","message":"lỗi lạ"}', "đề bài: viết về quota thuế");
    expect(error).not.toBeInstanceOf(QuotaExhaustedError);
  });
});

describe("collectCliUsage — thu token theo từng lượt", () => {
  it("cộng token của mọi lần gọi bên trong (kể cả lần thử lại JSON sai); null bị bỏ qua", async () => {
    const { usage, result } = await collectCliUsage(async () => {
      reportCliUsage({ tokensIn: 10, tokensOut: 2, costUsd: 0.5 });
      reportCliUsage(null);
      reportCliUsage({ tokensIn: 5, tokensOut: 1, costUsd: null });
      return "kết quả";
    });
    expect(result).toBe("kết quả");
    expect(usage).toEqual({ tokensIn: 15, tokensOut: 3, costUsd: 0.5 });
  });

  it("không ai báo gì → usage null (không phải 0)", async () => {
    const { usage } = await collectCliUsage(async () => undefined);
    expect(usage).toBeNull();
  });

  it("hai lượt chạy song song không đè số của nhau", async () => {
    const collectAfter = (tokens: number) => collectCliUsage(async () => {
      await new Promise((resolve) => setTimeout(resolve, tokens));
      reportCliUsage({ tokensIn: tokens, tokensOut: 1, costUsd: null });
    });
    const [a, b] = await Promise.all([collectAfter(20), collectAfter(5)]);
    expect(a.usage?.tokensIn).toBe(20);
    expect(b.usage?.tokensIn).toBe(5);
  });

  it("lượt lỗi vẫn trả usage đã thu được", async () => {
    await expect(collectCliUsage(async () => { reportCliUsage({ tokensIn: 7, tokensOut: 0, costUsd: null }); throw new Error("hỏng"); }))
      .rejects.toMatchObject({ message: "hỏng", usage: { tokensIn: 7, tokensOut: 0, costUsd: null } });
  });
});
