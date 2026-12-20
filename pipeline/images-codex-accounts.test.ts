import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Điều khiển cho các mock: ai được phép vẽ, ai hết lượt, các lần gọi đã xảy ra. */
const { ctl } = vi.hoisted(() => ({
  ctl: {
    codexCalls: [] as string[],
    behaviour: {} as Record<string, "ok" | "quota" | "boom" | "moderation">,
    reserve: true,
    reserveCalls: 0,
    refundCalls: 0,
    savedSecrets: [] as Array<[string, string | null]>,
    usage: [] as Array<[string, boolean]>,
    rotateTokenFor: "" as string,
  },
}));

vi.mock("@/lib/ai/cli", () => ({
  cliReady: () => true,
  codexImage: async (cred: string, _prompt: string, _aspect: string, persist?: (fresh: string) => Promise<void>) => {
    const who = JSON.parse(cred).who as string;
    ctl.codexCalls.push(who);
    if (ctl.rotateTokenFor === who) await persist?.(`token-moi-cua-${who}`);
    const { QuotaExhaustedError } = await import("@/lib/ai/gemini");
    const mode = ctl.behaviour[who] ?? "ok";
    if (mode === "quota") throw new QuotaExhaustedError(`${who} hết lượt`);
    if (mode === "boom") throw new Error("lỗi lạ");
    if (mode === "moderation") throw new Error("moderation_blocked");
    return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(20_000, 1)]);
  },
}));
vi.mock("@/db", () => ({ db: () => ({ select: () => ({ from: () => ({ where: async () => [{ value: [{ provider: "codex" }] }] }) }) }) }));
vi.mock("@/lib/secrets", () => ({
  saveSecret: async (env: string, value: string | null) => {
    ctl.savedSecrets.push([env, value]);
  },
}));
vi.mock("@/lib/ai/usage", () => ({
  recordUsage: async (model: string, limited: boolean) => {
    ctl.usage.push([model, limited]);
  },
}));
vi.mock("@/lib/ai/codex-plus-draw", () => ({
  tryReservePlusDraw: async () => {
    ctl.reserveCalls++;
    return ctl.reserve;
  },
  refundPlusDraw: async () => {
    ctl.refundCalls++;
  },
}));

vi.mock("@/lib/prompts/store", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/prompts/store")>()), promptText: (key: string) => key }));

const freshAuth = (who: string) => JSON.stringify({ who, last_refresh: new Date().toISOString() });
const OPTS = { width: 1280, height: 768, seed: 1 };

async function load() {
  vi.resetModules();
  vi.stubEnv("DATABASE_URL", "postgres://test");
  const images = await import("./images");
  const { QuotaExhaustedError } = await import("@/lib/ai/gemini");
  const { CODEX_ACCOUNTS } = await import("@/lib/constants/codex-account.constant");
  const { CodexAccountId } = await import("@/lib/ai/enums/CodexAccountId.enum");
  return { images, QuotaExhaustedError, plusLabel: CODEX_ACCOUNTS[CodexAccountId.Plus].imageModel };
}
const outFile = async () => path.join(await mkdtemp(path.join(os.tmpdir(), "plus-draw-")), "a.png");

beforeEach(() => {
  ctl.codexCalls = [];
  ctl.behaviour = {};
  ctl.reserve = true;
  ctl.reserveCalls = 0;
  ctl.refundCalls = 0;
  ctl.savedSecrets = [];
  ctl.usage = [];
  ctl.rotateTokenFor = "";
  delete process.env.DATABASE_URL;
  process.env.CODEX_AUTH_JSON = freshAuth("pro");
  process.env.CODEX_TEXT_AUTH_JSON = freshAuth("plus");
});

describe("AC-1 Pro hết lượt thì Plus vẽ bù", () => {
  it("Plus vẽ, ghi usage bằng nhãn Plus, Pro bị ghi hết lượt", async () => {
    ctl.behaviour = { pro: "quota" };
    const { images, plusLabel } = await load();
    const file = await outFile();
    const model = await images.drawImage("cảnh 1", file, OPTS);
    expect(ctl.codexCalls).toEqual(["pro", "plus"]);
    expect(model).toBe(plusLabel);
    expect(plusLabel).not.toBe("gpt-image (gói)");
    expect(ctl.usage).toContainEqual(["gpt-image (gói)", true]);
    expect(ctl.usage).toContainEqual([plusLabel, false]);
    expect((await readFile(file)).length).toBeGreaterThan(10_000);
  });

  it("ảnh sau không gọi lại Pro đã hết lượt trong lượt chạy", async () => {
    ctl.behaviour = { pro: "quota" };
    const { images } = await load();
    await images.drawImage("cảnh 1", await outFile(), OPTS);
    await images.drawImage("cảnh 2", await outFile(), OPTS);
    expect(ctl.codexCalls).toEqual(["pro", "plus", "plus"]);
  });

  it("Pro còn lượt thì Plus không được đụng và không đặt chỗ trần", async () => {
    const { images } = await load();
    const model = await images.drawImage("cảnh 1", await outFile(), OPTS);
    expect(ctl.codexCalls).toEqual(["pro"]);
    expect(model).toBe("gpt-image (gói)");
    expect(ctl.reserveCalls).toBe(0);
  });
});

describe("AC-2 Plus cũng hết lượt", () => {
  it("ném QuotaExhaustedError và các ảnh sau không gọi CLI lần nữa (không lặp kiểu #10095)", async () => {
    ctl.behaviour = { pro: "quota", plus: "quota" };
    const { images, QuotaExhaustedError } = await load();
    await expect(images.drawImage("cảnh 1", await outFile(), OPTS)).rejects.toBeInstanceOf(QuotaExhaustedError);
    expect(ctl.codexCalls).toEqual(["pro", "plus"]);
    await expect(images.drawImage("cảnh 2", await outFile(), OPTS)).rejects.toBeInstanceOf(QuotaExhaustedError);
    expect(ctl.codexCalls).toEqual(["pro", "plus"]);
    expect(ctl.usage).toContainEqual([expect.stringContaining("Plus"), true]);
  });

  it("Plus hết lượt nhưng Pro còn (sau khi Plus được dùng làm nơi khác) không đánh dấu nhầm Pro", async () => {
    ctl.behaviour = { pro: "quota", plus: "quota" };
    const { images } = await load();
    await images.drawImage("cảnh 1", await outFile(), OPTS).catch(() => {});
    const proUsage = ctl.usage.filter(([model, limited]) => limited && model === "gpt-image (gói)");
    const plusUsage = ctl.usage.filter(([model, limited]) => limited && model.includes("Plus"));
    expect(proUsage).toHaveLength(1);
    expect(plusUsage).toHaveLength(1);
  });
});

describe("AC-3 lỗi khác của Pro giữ hành vi cũ, không nhảy sang Plus", () => {
  it("lỗi lạ của Pro không gọi Plus", async () => {
    ctl.behaviour = { pro: "boom" };
    const { images } = await load();
    await expect(images.drawImage("cảnh 1", await outFile(), OPTS)).rejects.toThrow("lỗi lạ");
    expect(ctl.codexCalls).toEqual(["pro"]);
    expect(ctl.reserveCalls).toBe(0);
  });

  it("kiểm duyệt Pro vẫn thử prompt dịu trên Pro rồi mới báo lỗi, không sang Plus", async () => {
    ctl.behaviour = { pro: "moderation" };
    const { images } = await load();
    await expect(images.drawImage("cảnh 1", await outFile(), OPTS)).rejects.toThrow("moderation_blocked");
    expect(ctl.codexCalls).toEqual(["pro", "pro", "pro"]);
  });
});

describe("AC-4 chọn acc theo cấu hình", () => {
  it("không có CODEX_AUTH_JSON thì Plus vẽ luôn", async () => {
    delete process.env.CODEX_AUTH_JSON;
    const { images, plusLabel } = await load();
    expect(await images.drawImage("cảnh 1", await outFile(), OPTS)).toBe(plusLabel);
    expect(ctl.codexCalls).toEqual(["plus"]);
  });

  it("không có CODEX_TEXT_AUTH_JSON: Pro hết lượt thì báo hết lượt y như cũ", async () => {
    delete process.env.CODEX_TEXT_AUTH_JSON;
    ctl.behaviour = { pro: "quota" };
    const { images, QuotaExhaustedError } = await load();
    await expect(images.drawImage("cảnh 1", await outFile(), OPTS)).rejects.toBeInstanceOf(QuotaExhaustedError);
    expect(ctl.codexCalls).toEqual(["pro"]);
    expect(ctl.reserveCalls).toBe(0);
  });
});

describe("AC-5 trần ảnh Plus mỗi ngày", () => {
  it("chạm trần: coi như hết, không gọi CLI Plus, ném QuotaExhaustedError và nhớ trong lượt chạy", async () => {
    ctl.behaviour = { pro: "quota" };
    ctl.reserve = false;
    const { images, QuotaExhaustedError } = await load();
    await expect(images.drawImage("cảnh 1", await outFile(), OPTS)).rejects.toBeInstanceOf(QuotaExhaustedError);
    await expect(images.drawImage("cảnh 2", await outFile(), OPTS)).rejects.toBeInstanceOf(QuotaExhaustedError);
    expect(ctl.codexCalls).toEqual(["pro"]);
    expect(ctl.reserveCalls).toBe(1);
  });
});

describe("AC-6 token xoay của Plus lưu đúng secret", () => {
  it("Plus xoay token → saveSecret(CODEX_TEXT_AUTH_JSON), không ghi CODEX_AUTH_JSON", async () => {
    ctl.behaviour = { pro: "quota" };
    ctl.rotateTokenFor = "plus";
    const { images } = await load();
    await images.drawImage("cảnh 1", await outFile(), OPTS);
    expect(ctl.savedSecrets).toEqual([["CODEX_TEXT_AUTH_JSON", "token-moi-cua-plus"]]);
  });

  it("Pro xoay token → vẫn lưu CODEX_AUTH_JSON (AC-8)", async () => {
    ctl.rotateTokenFor = "pro";
    const { images } = await load();
    await images.drawImage("cảnh 1", await outFile(), OPTS);
    expect(ctl.savedSecrets).toEqual([["CODEX_AUTH_JSON", "token-moi-cua-pro"]]);
  });
});

describe("hoàn suất trần khi lượt Plus hỏng", () => {
  it("Plus lỗi không đốt bucket (token hỏng, mạng…) → hoàn đúng 1 suất và ném lỗi", async () => {
    ctl.behaviour = { pro: "quota", plus: "boom" };
    const { images } = await load();
    await expect(images.drawImage("cảnh 1", await outFile(), OPTS)).rejects.toThrow("lỗi lạ");
    expect(ctl.reserveCalls).toBe(1);
    expect(ctl.refundCalls).toBe(1);
  });

  it("Plus bị kiểm duyệt (OpenAI vẫn tính lượt) → KHÔNG hoàn suất", async () => {
    ctl.behaviour = { pro: "quota", plus: "moderation" };
    const { images } = await load();
    await images.drawImage("cảnh 1", await outFile(), OPTS).catch(() => {});
    expect(ctl.refundCalls).toBe(0);
  });

  it("Plus hết lượt → KHÔNG hoàn suất", async () => {
    ctl.behaviour = { pro: "quota", plus: "quota" };
    const { images } = await load();
    await images.drawImage("cảnh 1", await outFile(), OPTS).catch(() => {});
    expect(ctl.refundCalls).toBe(0);
  });

  it("Pro lỗi lạ không đụng suất Plus", async () => {
    ctl.behaviour = { pro: "boom" };
    const { images } = await load();
    await images.drawImage("cảnh 1", await outFile(), OPTS).catch(() => {});
    expect(ctl.reserveCalls).toBe(0);
    expect(ctl.refundCalls).toBe(0);
  });
});
