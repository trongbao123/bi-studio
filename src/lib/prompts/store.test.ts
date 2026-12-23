import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PromptKind, type PromptSpec } from "./registry/spec";
import { PROMPT_CACHE_MS } from "./constants/prompt-pack.constant";
import { PROMPT_KEYS } from "./registry";
import { absentPromptKeys, clearPromptPack, ensurePromptPack, installPromptPack, invalidPromptKeys, loadPromptPack, PromptPackError, promptList, promptText, rejectedPromptKeys } from "./store";

const SPECS: Record<string, PromptSpec> = {
  "life.writer_system": { kind: PromptKind.Text, vars: ["name"] },
  "life.banned": { kind: PromptKind.List, vars: [] },
};

const FULL_ROWS = [
  { key: "prompt:life.writer_system", value: { t: "[w] {{name}}" } },
  { key: "prompt:life.banned", value: { list: ["a", "b"] } },
];

beforeEach(() => {
  clearPromptPack();
});

afterEach(() => {
  clearPromptPack();
  vi.useRealTimers();
});

describe("loadPromptPack", () => {
  it("AC-2 thiếu khoá thì throw PromptPackError nêu đúng tên khoá, không đọc gì khác", async () => {
    const fetchRows = vi.fn().mockResolvedValue([FULL_ROWS[0]]);
    const error = await loadPromptPack({ registry: SPECS, fetchRows }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PromptPackError);
    expect((error as PromptPackError).missing).toEqual(["life.banned"]);
    expect((error as Error).message).toContain("life.banned");
    expect((error as Error).message).not.toContain("life.writer_system");
  });

  it("sai loại t/list thì throw và nêu khoá sai", async () => {
    const rows = [{ key: "prompt:life.writer_system", value: { list: ["x"] } }, FULL_ROWS[1]];
    const error = await loadPromptPack({ registry: SPECS, fetchRows: async () => rows }).catch((e: unknown) => e);
    expect((error as PromptPackError).invalid).toEqual(["life.writer_system"]);
  });

  it("template có biến ngoài registry thì throw", async () => {
    const rows = [{ key: "prompt:life.writer_system", value: { t: "{{khac}}" } }, FULL_ROWS[1]];
    await expect(loadPromptPack({ registry: SPECS, fetchRows: async () => rows })).rejects.toThrow(/life\.writer_system/);
  });

  it("đủ khoá thì nạp, trả hash 8 ký tự + số khoá, bỏ qua khoá không thuộc registry", async () => {
    const rows = [...FULL_ROWS, { key: "prompt:life.moi_them", value: { t: "x" } }, { key: "prompt:khong_namespace", value: 5 }];
    const info = await loadPromptPack({ registry: SPECS, fetchRows: async () => rows });
    expect(info.keys).toBe(2);
    expect(info.hash).toMatch(/^[0-9a-f]{8}$/);
    expect(promptText("life.writer_system", { name: "Lan" })).toBe("[w] Lan");
    expect(promptList("life.banned")).toEqual(["a", "b"]);
  });

  it("nạp rồi thì không đọc lại (pipeline giữ một pack suốt run)", async () => {
    const fetchRows = vi.fn().mockResolvedValue(FULL_ROWS);
    await loadPromptPack({ registry: SPECS, fetchRows });
    await loadPromptPack({ registry: SPECS, fetchRows });
    expect(fetchRows).toHaveBeenCalledTimes(1);
  });

  it("TTL: quá maxAgeMs thì nạp lại, chưa quá thì không", async () => {
    vi.useFakeTimers();
    const fetchRows = vi.fn().mockResolvedValue(FULL_ROWS);
    await loadPromptPack({ registry: SPECS, fetchRows, maxAgeMs: PROMPT_CACHE_MS });
    vi.advanceTimersByTime(PROMPT_CACHE_MS - 1);
    await loadPromptPack({ registry: SPECS, fetchRows, maxAgeMs: PROMPT_CACHE_MS });
    expect(fetchRows).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2);
    await loadPromptPack({ registry: SPECS, fetchRows, maxAgeMs: PROMPT_CACHE_MS });
    expect(fetchRows).toHaveBeenCalledTimes(2);
  });

  it("DB lỗi: thử lại 3 lần với backoff 1/2/4 s rồi throw 'DB unreachable'", async () => {
    const fetchRows = vi.fn().mockRejectedValue(new Error("ECONNREFUSED"));
    const sleep = vi.fn().mockResolvedValue(undefined);
    await expect(loadPromptPack({ registry: SPECS, fetchRows, sleep })).rejects.toThrow(/DB unreachable/);
    expect(fetchRows).toHaveBeenCalledTimes(4);
    expect(sleep.mock.calls.map(call => call[0])).toEqual([1000, 2000, 4000]);
  });

  it("DB lỗi một lần rồi phục hồi thì vẫn nạp được", async () => {
    const fetchRows = vi.fn().mockRejectedValueOnce(new Error("timeout")).mockResolvedValue(FULL_ROWS);
    const info = await loadPromptPack({ registry: SPECS, fetchRows, sleep: async () => undefined });
    expect(info.keys).toBe(2);
  });
});

describe("ensurePromptPack", () => {
  it("phía Next: nạp rồi dùng lại trong TTL, quá TTL thì nạp lại", async () => {
    vi.useFakeTimers();
    const fetchRows = vi.fn().mockResolvedValue(FULL_ROWS);
    await ensurePromptPack({ registry: SPECS, fetchRows });
    vi.advanceTimersByTime(PROMPT_CACHE_MS + 1);
    await ensurePromptPack({ registry: SPECS, fetchRows });
    expect(fetchRows).toHaveBeenCalledTimes(2);
  });
});

describe("promptText / promptList", () => {
  it("chưa nạp pack thì throw", () => {
    expect(() => promptText("life.writer_system", { name: "a" })).toThrow(PromptPackError);
    expect(() => promptList("life.banned")).toThrow(PromptPackError);
  });

  it("AC-3 caller thiếu biến thì throw, không gửi {{name}}", () => {
    installPromptPack({ "life.writer_system": { t: "[w] {{name}}" }, "life.banned": { list: ["a"] } }, SPECS);
    expect(() => promptText("life.writer_system", {})).toThrow(/name/);
  });

  it("khoá lạ hoặc sai loại thì throw", () => {
    installPromptPack({ "life.writer_system": { t: "[w] {{name}}" }, "life.banned": { list: ["a"] } }, SPECS);
    expect(() => promptText("life.khong_co", {})).toThrow(PromptPackError);
    expect(() => promptText("life.banned")).toThrow(PromptPackError);
    expect(() => promptList("life.writer_system")).toThrow(PromptPackError);
  });

  it("promptList trả bản sao: sửa kết quả không làm hỏng pack", () => {
    installPromptPack({ "life.writer_system": { t: "x {{name}}" }, "life.banned": { list: ["a"] } }, SPECS);
    promptList("life.banned").push("zzz");
    expect(promptList("life.banned")).toEqual(["a"]);
  });

  it("installPromptPack thiếu khoá thì throw như loadPromptPack", () => {
    expect(() => installPromptPack({ "life.banned": { list: [] } }, SPECS)).toThrow(/life\.writer_system/);
  });
});

describe("độ bền khi DB lỗi và request đồng thời", () => {
  it("quá TTL mà DB lỗi thì giữ pack cũ (stale-while-error), không ném", async () => {
    vi.useFakeTimers();
    const fetchRows = vi.fn().mockResolvedValueOnce(FULL_ROWS).mockRejectedValue(new Error("ECONNREFUSED"));
    const first = await ensurePromptPack({ registry: SPECS, fetchRows, sleep: async () => undefined });
    vi.advanceTimersByTime(PROMPT_CACHE_MS + 1);
    const second = await ensurePromptPack({ registry: SPECS, fetchRows, sleep: async () => undefined });

    expect(second).toEqual(first);
    expect(promptList("life.banned")).toEqual(["a", "b"]);
  });

  it("nhiều request đồng thời quá TTL chỉ đọc DB một lần", async () => {
    const fetchRows = vi.fn().mockResolvedValue(FULL_ROWS);
    await Promise.all([loadPromptPack({ registry: SPECS, fetchRows }), loadPromptPack({ registry: SPECS, fetchRows }), loadPromptPack({ registry: SPECS, fetchRows })]);

    expect(fetchRows).toHaveBeenCalledTimes(1);
  });
});

describe("khoá tuỳ chọn của một kênh", () => {
  const specs: Record<string, PromptSpec> = { ...SPECS, "football.writer_system": { kind: PromptKind.Text, vars: [], optional: true } };
  const base = { "life.writer_system": { t: "[w] {{name}}" }, "life.banned": { list: ["a"] } };

  it("thiếu khoá tuỳ chọn không chặn pack; dùng tới mới báo thiếu", () => {
    installPromptPack(base, specs);

    expect(promptList("life.banned")).toEqual(["a"]);
    expect(() => promptText("football.writer_system")).toThrow(PromptPackError);
    expect(absentPromptKeys(["football.writer_system", "life.banned"])).toEqual(["football.writer_system"]);
  });

  it("khoá tuỳ chọn sai loại không chặn kênh khác và được báo là sai, không phải thiếu", () => {
    installPromptPack({ ...base, "football.writer_system": { list: ["x"] } }, specs);

    expect(rejectedPromptKeys(["football.writer_system"])).toEqual(["football.writer_system"]);
    expect(absentPromptKeys(["football.writer_system"])).toEqual([]);
  });

  it("mọi khoá football trong registry thật đều tuỳ chọn", () => {
    const football = Object.entries(PROMPT_KEYS).filter(([key]) => key.startsWith("football."));

    expect(football.length).toBeGreaterThan(0);
    expect(football.every(([, spec]) => spec.optional)).toBe(true);
  });
});

describe("invalidPromptKeys", () => {
  it("nêu khoá lạ, sai loại và sai biến; khoá hợp lệ thì không", () => {
    const entries = {
      "life.writer_system": { t: "[w] {{khac}}" },
      "life.banned": { list: ["a"] },
      "khong.co": { t: "x" },
    };

    expect(invalidPromptKeys(entries, SPECS).sort()).toEqual(["khong.co", "life.writer_system"]);
  });
});
