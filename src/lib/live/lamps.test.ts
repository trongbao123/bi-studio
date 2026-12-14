import { describe, expect, it } from "vitest";
import type { ImageProviderId } from "@/lib/ai/routing";
import { bySource, type UsageRow } from "@/lib/ai/sources";
import { aiStatusSummary, buildLamps, isImageQuotaExhausted } from "./lamps";
import type { LiveStatus } from "./types";

const CLI_OK = { claude: true, chatgpt: true };
const CODEX_IMAGE_MODEL = "gpt-image (gói)";
const CODEX_PLAN_MODEL = "codex (gói)";
const GROK_MODEL = "grok-imagine-image-2.0";
const GPT_API_IMAGE_MODEL = "gpt-image-2";
const CLOUDFLARE_MODEL = "@cf/black-forest-labs/flux-1-schnell";
const DEEPINFRA_MODEL = "black-forest-labs/FLUX-1-schnell";
const ALL_FLUX_ROUTES: ImageProviderId[] = ["codex", "cloudflare", "deepinfra"];

/** Dòng ai_usage hôm nay: `limited` kèm 0 lượt như recordUsage ghi khi hết lượt. */
function usageRow(model: string, limited: boolean, calls = 5): UsageRow {
  return { day: "2026-12-14", model, calls: limited ? 0 : calls, limited };
}

function lampsOf(rows: UsageRow[], imageRoutes: ImageProviderId[] = ALL_FLUX_ROUTES) {
  return buildLamps({ today: bySource(rows), cliOk: CLI_OK, imageRoutes } satisfies Pick<LiveStatus, "today" | "cliOk" | "imageRoutes">);
}

const ALL_IMAGE_LIMITED = [usageRow(CODEX_IMAGE_MODEL, true), usageRow(CLOUDFLARE_MODEL, true), usageRow(DEEPINFRA_MODEL, true)];

describe("aiStatusSummary", () => {
  it("AC-2: mọi nguồn ổn thì 'AI ổn'", () => {
    const summary = aiStatusSummary(lampsOf([usageRow("gemini-3.8-flash", false)]));

    expect(summary).toMatchObject({ ok: true, text: "AI ổn" });
  });

  it("AC-2: nguồn ảnh hết lượt thì 'Ảnh hết lượt'", () => {
    expect(aiStatusSummary(lampsOf(ALL_IMAGE_LIMITED))).toMatchObject({ ok: false, text: "Ảnh hết lượt" });
  });

  it("AC-2: nhiều nguồn hết thì nối bằng dấu phẩy theo thứ tự đèn", () => {
    const rows = [usageRow("gemini-3.8-flash", true), ...ALL_IMAGE_LIMITED];

    expect(aiStatusSummary(lampsOf(rows))).toMatchObject({ ok: false, text: "Gemini, Ảnh hết lượt" });
  });

  it("AC-2: đèn partial (đang chạy dự phòng) vẫn là 'AI ổn'", () => {
    const rows = [usageRow("gemini-3.8-flash", true), usageRow("gemini-3.6-flash", false)];

    expect(aiStatusSummary(lampsOf(rows))).toMatchObject({ ok: true, text: "AI ổn" });
  });

  it("AC-2: đèn off (chưa kết nối) không được tính là nguồn ổn — mọi đèn off thì 'AI chưa kết nối'", () => {
    const offLamps = lampsOf([]).map((lamp) => ({ ...lamp, lamp: "off" as const }));

    expect(aiStatusSummary(offLamps)).toMatchObject({ ok: false, connected: false, text: "AI chưa kết nối" });
  });

  it("AC-2: còn đèn kết nối thì đèn off bị bỏ qua", () => {
    const lamps = lampsOf([usageRow("gemini-3.8-flash", false)]).map((lamp) => (lamp.key === "claude" ? { ...lamp, lamp: "off" as const } : lamp));

    expect(aiStatusSummary(lamps)).toMatchObject({ ok: true, connected: true, text: "AI ổn" });
  });
});

describe("isImageQuotaExhausted", () => {
  it("AC-4: mọi nguồn trong cấu hình vẽ ảnh limited thì true", () => {
    expect(isImageQuotaExhausted(lampsOf(ALL_IMAGE_LIMITED))).toBe(true);
  });

  it("AC-4: còn một nguồn ảnh chạy được thì false", () => {
    const rows = [usageRow(CODEX_IMAGE_MODEL, true), usageRow(CLOUDFLARE_MODEL, false)];

    expect(isImageQuotaExhausted(lampsOf(rows))).toBe(false);
  });

  it("AC-4: không có dữ liệu ảnh hôm nay thì false (nguồn chưa có dòng là còn lượt)", () => {
    expect(isImageQuotaExhausted(lampsOf([]))).toBe(false);
  });

  it("AC-4: nguồn khác hết lượt mà ảnh còn thì false", () => {
    const rows = [usageRow("gemini-3.8-flash", true), usageRow(CLOUDFLARE_MODEL, false)];

    expect(isImageQuotaExhausted(lampsOf(rows))).toBe(false);
  });

  it("AC-4: image_routing=[codex] và 'codex (gói)' limited thì hết lượt, chip 'Ảnh hết lượt'", () => {
    const lamps = lampsOf([usageRow(CODEX_PLAN_MODEL, true)], ["codex"]);

    expect(isImageQuotaExhausted(lamps)).toBe(true);
    expect(aiStatusSummary(lamps)).toMatchObject({ ok: false, text: "Ảnh hết lượt" });
  });

  it("AC-4: GPT API hết nhưng Grok xếp trong cấu hình còn thì không cảnh báo", () => {
    const rows = [usageRow(GPT_API_IMAGE_MODEL, true), usageRow(GROK_MODEL, false)];

    expect(isImageQuotaExhausted(lampsOf(rows, ["openai", "grok"]))).toBe(false);
  });

  it("AC-4: GPT API hết, Grok chưa có dòng hôm nay thì không cảnh báo", () => {
    expect(isImageQuotaExhausted(lampsOf([usageRow(GPT_API_IMAGE_MODEL, true)], ["openai", "grok"]))).toBe(false);
  });

  it("AC-4: Grok hết lượt, Grok là nguồn duy nhất trong cấu hình thì cảnh báo", () => {
    expect(isImageQuotaExhausted(lampsOf([usageRow(GROK_MODEL, true)], ["grok"]))).toBe(true);
  });

  it("AC-4: nguồn ngoài cấu hình hết lượt không làm hết lượt vẽ", () => {
    const rows = [usageRow(CLOUDFLARE_MODEL, true), usageRow(CODEX_IMAGE_MODEL, false)];

    expect(isImageQuotaExhausted(lampsOf(rows, ["codex"]))).toBe(false);
  });

  it("AC-4: cấu hình vẽ ảnh rỗng thì không cảnh báo", () => {
    expect(isImageQuotaExhausted(lampsOf(ALL_IMAGE_LIMITED, []))).toBe(false);
  });
});
