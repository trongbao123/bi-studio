import { describe, expect, it } from "vitest";
import type { SourceDay } from "@/lib/ai/sources";
import { aiStatusSummary, buildLamps, isImageQuotaExhausted } from "./lamps";
import type { LiveStatus } from "./types";

const CLI_OK = { claude: true, chatgpt: true };
const LIMITED_DAY: SourceDay = { calls: 5, limited: true, models: [] };
const ACTIVE_DAY: SourceDay = { calls: 5, limited: false, models: [] };
const PARTIAL_DAY: SourceDay = { calls: 5, limited: false, partial: true, models: [] };

function lampsOf(today: LiveStatus["today"]) {
  return buildLamps({ today, cliOk: CLI_OK });
}

describe("aiStatusSummary", () => {
  it("AC-2: mọi nguồn ổn thì 'AI ổn'", () => {
    expect(aiStatusSummary(lampsOf({ "gemini-free": ACTIVE_DAY }))).toEqual({ ok: true, text: "AI ổn" });
  });

  it("AC-2: nguồn ảnh hết lượt thì 'Ảnh hết lượt'", () => {
    const today = { "chatgpt-image": LIMITED_DAY, cloudflare: LIMITED_DAY, deepinfra: LIMITED_DAY };

    expect(aiStatusSummary(lampsOf(today))).toEqual({ ok: false, text: "Ảnh hết lượt" });
  });

  it("AC-2: nhiều nguồn hết thì nối bằng dấu phẩy theo thứ tự đèn", () => {
    const today = { "gemini-free": LIMITED_DAY, "chatgpt-image": LIMITED_DAY, cloudflare: LIMITED_DAY, deepinfra: LIMITED_DAY };

    expect(aiStatusSummary(lampsOf(today))).toEqual({ ok: false, text: "Gemini, Ảnh hết lượt" });
  });

  it("AC-2: đèn partial (đang chạy dự phòng) vẫn là 'AI ổn'", () => {
    expect(aiStatusSummary(lampsOf({ "gemini-free": PARTIAL_DAY }))).toEqual({ ok: true, text: "AI ổn" });
  });
});

describe("isImageQuotaExhausted", () => {
  it("AC-4: mọi nguồn ảnh limited thì true", () => {
    const today = { "chatgpt-image": LIMITED_DAY, cloudflare: LIMITED_DAY, deepinfra: LIMITED_DAY };

    expect(isImageQuotaExhausted(lampsOf(today))).toBe(true);
  });

  it("AC-4: còn một nguồn ảnh chạy được thì false", () => {
    const today = { "chatgpt-image": LIMITED_DAY, cloudflare: ACTIVE_DAY };

    expect(isImageQuotaExhausted(lampsOf(today))).toBe(false);
  });

  it("AC-4: không có dữ liệu ảnh hôm nay thì false", () => {
    expect(isImageQuotaExhausted(lampsOf({}))).toBe(false);
  });

  it("AC-4: nguồn khác hết lượt mà ảnh còn thì false", () => {
    expect(isImageQuotaExhausted(lampsOf({ "gemini-free": LIMITED_DAY, cloudflare: ACTIVE_DAY }))).toBe(false);
  });
});
