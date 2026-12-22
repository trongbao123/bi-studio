import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { LimitRow } from "@/lib/limits";
import { AiQuotaView } from "./ai-quota-view";

/** Hàng hạn mức giả. */
function rowOf(id: string, name: string, source: LimitRow["source"]): LimitRow {
  return { id, name, brand: "claude", source, windows: [{ label: "30 ngày", used: 1, total: 100, percent: 1, unit: "lượt", resetsAt: null }], note: null, asOf: null };
}

describe("AC-11 khối Hạn mức AI ở Tình trạng", () => {
  const long = "Claude · gói Pro, Grok, Cloudflare Workers AI, GitHub Actions, Kaggle GPU (clip động), YouTube Data API";
  const markup = renderToStaticMarkup(createElement(AiQuotaView, { providers: [rowOf("a", "ChatGPT · gói Plus (Codex)", "api"), rowOf("b", long, "none")] }));

  it("không cắt dòng bằng truncate, cho xuống hàng", () => {
    expect(markup).not.toContain("truncate");
    expect(markup).toContain("flex-wrap");
  });

  it("dòng đã đo vẫn hiện tên và số, phần chưa đo gom một dòng nói đủ tên", () => {
    expect(markup).toContain("ChatGPT · gói Plus (Codex)");
    expect(markup).toContain(`Chưa đo: ${long}`);
  });
});
