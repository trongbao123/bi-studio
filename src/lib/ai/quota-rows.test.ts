import { describe, expect, it } from "vitest";
import type { PlanLimits } from "./plan-limits";
import { AiSourceId } from "./enums/AiSourceId.enum";
import { buildQuotaRows } from "./quota-rows";

const plan: PlanLimits = {
  codex: { plan: "plus", at: "2026-12-22T10:00:00Z", windows: [{ label: "Khung 5 giờ", percent: 100, resetsAt: "2026-12-22T07:20:00Z" }, { label: "Tuần", percent: 61, resetsAt: null }] },
  claude: { plan: "pro", at: "2026-12-22T10:00:00Z", windows: [{ label: "Khung 5 giờ", percent: 42, resetsAt: "2026-12-22T09:40:00Z" }] },
};
const kaggle = { usedSeconds: 25.5 * 3600, totalSeconds: 30 * 3600, refreshAt: "2026-12-26T00:00:00Z", hasEverRun: true };

describe("buildQuotaRows (không bịa số: không đo được thì null)", () => {
  const rows = buildQuotaRows({ plan, kaggle });
  const byId = (id: AiSourceId) => rows.find((row) => row.source === id);

  it("Codex/Claude lấy cửa sổ đầy nhất từ snapshot gói, kèm giờ mở lại theo giờ VN", () => {
    expect(byId(AiSourceId.Codex)).toMatchObject({ usedPercent: 100, note: "Khung 5 giờ · mở lại 14:20" });
    expect(byId(AiSourceId.Claude)).toMatchObject({ usedPercent: 42, note: "Khung 5 giờ · mở lại 16:40" });
  });

  it("Kaggle GPU tính từ giây đã dùng / tổng", () => {
    expect(byId(AiSourceId.Gpu)).toMatchObject({ usedPercent: 85, note: "25,5 / 30 giờ tuần này" });
  });

  it("Antigravity, Gemini web, ChatGPT web không đo được: percent null + giải thích", () => {
    for (const id of [AiSourceId.Antigravity, AiSourceId.GeminiWeb, AiSourceId.ChatGptWeb]) {
      expect(byId(id)?.usedPercent).toBeNull();
      expect(byId(id)?.note).toMatch(/chưa đo|không có số/i);
    }
  });

  it("thiếu snapshot gói hoặc Kaggle thì null, không về 0", () => {
    const empty = buildQuotaRows({ plan: {}, kaggle: null });
    expect(empty.find((row) => row.source === AiSourceId.Codex)?.usedPercent).toBeNull();
    expect(empty.find((row) => row.source === AiSourceId.Gpu)?.usedPercent).toBeNull();
  });
});
