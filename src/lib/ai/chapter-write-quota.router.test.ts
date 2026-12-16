import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/secrets", () => ({ loadSecrets: vi.fn(async () => undefined), saveSecret: vi.fn() }));
const subscriptionCall = vi.hoisted(() => vi.fn());
vi.mock("./job-routing", async (original) => ({ ...(await original<typeof import("./job-routing")>()), loadJobOverrides: async () => ({}) }));
vi.mock("./job-usage", async (original) => ({ ...(await original<typeof import("./job-usage")>()), recordJobUsage: vi.fn() }));
vi.mock("./cli", async (original) => ({
  ...(await original<typeof import("./cli")>()),
  cliReady: () => true,
  CliProvider: class {
    lastModel = "fixture";
    generateText(req: unknown) { return subscriptionCall(req); }
    generateJson(req: unknown) { return subscriptionCall(req); }
  },
}));

const savedEnv = { ...process.env };
const NOON_VN = new Date("2026-12-16T05:00:00Z");

beforeEach(() => {
  process.env = { ...savedEnv, CLAUDE_CODE_OAUTH_TOKEN: "c", CODEX_TEXT_AUTH_JSON: "x", GEMINI_OAUTH_CREDS: "g" };
  delete process.env.DATABASE_URL;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOON_VN);
  vi.resetModules();
  subscriptionCall.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
  process.env = { ...savedEnv };
});

/** Giữ suất cho chương 1 rồi chạy `run` dưới suất đó, qua `textProvider()` thật. */
async function runUnderSlot(run: (textProvider: () => { generateText(req: { job: string; system: string; prompt: string }): Promise<string> }) => Promise<unknown>) {
  const quota = await import("./chapter-write-quota");
  const { textProvider } = await import("./index");
  const slot = (await quota.tryReserveChapterWrite(1))!;
  const outcome = await quota.withChapterWriteSlot(slot, () => run(textProvider as never)).catch((error: Error) => error);

  return { quota, outcome };
}

describe("TOKEN-METER cờ aiStarted đi qua textProvider() thật", () => {
  it("AI đã được gọi rồi lỗi: KHÔNG hoàn suất (chương thứ 3 vẫn bị chặn)", async () => {
    subscriptionCall.mockRejectedValue(new Error("provider sập"));
    const { quota, outcome } = await runUnderSlot((textProvider) => textProvider().generateText({ job: "writer", system: "s", prompt: "p" }));
    expect(outcome).toBeInstanceOf(Error);
    expect(subscriptionCall).toHaveBeenCalled();
    expect(await quota.tryReserveChapterWrite(2)).not.toBeNull();
    expect(await quota.tryReserveChapterWrite(3)).toBeNull();
  });

  it("lỗi trước khi AI chạy (job sai, chưa gọi provider): hoàn suất", async () => {
    const { quota, outcome } = await runUnderSlot((textProvider) => textProvider().generateText({ job: "khong-co-job", system: "s", prompt: "p" }));
    expect(outcome).toBeInstanceOf(Error);
    expect(subscriptionCall).not.toHaveBeenCalled();
    expect(await quota.tryReserveChapterWrite(2)).not.toBeNull();
    expect(await quota.tryReserveChapterWrite(3)).not.toBeNull();
  });
});
