import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { bySource, type UsageRow } from "@/lib/ai/sources";
import type { LiveStatus, RenderingNow } from "@/lib/live/types";

vi.mock("@/lib/live/store", () => ({ useLive: () => ({ status: null, stats: null }) }));

import { TopStatusLive } from "./top-status-live";

const CODEX_PLAN_MODEL = "codex (gói)";
const RENDERING: RenderingNow = { id: 9, number: 39, pct: 0.4, live: null, updatedAt: "2026-12-19T00:00:00Z" };

function statusOf(rows: UsageRow[], queued: number, rendering: RenderingNow | null): LiveStatus {
  return { rendering, kaggle: null, queued, today: bySource(rows), cliOk: { claude: true, chatgpt: true }, imageRoutes: ["codex"] };
}

function render(rows: UsageRow[], queued = 0, rendering: RenderingNow | null = null): string {
  return renderToStaticMarkup(createElement(TopStatusLive, { initial: statusOf(rows, queued, rendering) }));
}

const IMAGE_EXHAUSTED: UsageRow[] = [{ day: "2026-12-14", model: CODEX_PLAN_MODEL, calls: 0, limited: true }];

describe("TopStatusLive", () => {
  it("AC: máy không dựng gì thì 'Máy đang rảnh'", () => {
    expect(render([])).toContain("Máy đang rảnh");
  });

  it("AC: có video đang dựng hoặc đang xếp hàng thì 'Máy đang bận'", () => {
    expect(render([], 0, RENDERING)).toContain("Máy đang bận");
    expect(render([], 3)).toContain("Máy đang bận");
  });

  it("AC: thanh trên không còn dải giờ xem/sub, nút kênh YouTube hay chip AI ổn", () => {
    const markup = render([]);

    expect(markup).not.toContain("Giờ xem");
    expect(markup).not.toContain("Sub ");
    expect(markup).not.toContain("youtube.com");
    expect(markup).not.toContain("AI ổn");
  });

  it("AC: không có gì cần làm thì không có cảnh báo", () => {
    expect(render([])).not.toContain("data-top-alert");
  });

  it("AC: ảnh hết lượt kèm số video đang chờ, bấm sang Hệ thống", () => {
    const markup = render(IMAGE_EXHAUSTED, 3);

    expect(markup).toContain("Ảnh AI hết lượt · 3 video đang chờ");
    expect(markup).toContain('href="/studio"');
  });

  it("AC: ảnh hết lượt mà không có video chờ thì chỉ nói hết lượt", () => {
    expect(render(IMAGE_EXHAUSTED, 0)).toContain("Ảnh AI hết lượt<");
  });

  it("AC: luôn nhiều nhất MỘT cảnh báo", () => {
    expect(render(IMAGE_EXHAUSTED, 3).match(/data-top-alert/g)).toHaveLength(1);
  });
});
