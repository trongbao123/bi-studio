import { PgDialect } from "drizzle-orm/pg-core";
import { createElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { connection, cookie, videoCards, analyticsWhere } = vi.hoisted(() => ({
  connection: vi.fn(async () => {}),
  cookie: vi.fn(),
  videoCards: vi.fn(),
  analyticsWhere: vi.fn(),
}));

vi.mock("next/server", () => ({ connection }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => createElement("a", { href }, children) }));
vi.mock("@/lib/cached", () => ({ cachedLimits: async () => [] }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: cookie }) }));
vi.mock("@/lib/studio", () => ({ videoCards }));
vi.mock("@/components/channel-switch", () => ({ ChannelSwitch: () => null }));
vi.mock("@/lib/youtube-stats", () => ({ currentPublicationMeta: null, currentLegacyShort: null, RECENT_PUBLISHED_EPISODES_PER_CHANNEL: 50, readStatsSnapshot: async () => ({ videos: {} }) }));
vi.mock("@/lib/vidiq-stats", () => ({ readVidiqStats: async () => ({ videos: {} }) }));
vi.mock("@/lib/video-insights-snapshot", () => ({ readVideoInsightsSnapshot: async () => ({}) }));
vi.mock("@/db", async () => {
  const { sql } = await import("drizzle-orm");

  /**
   * Chuỗi truy vấn giả: ghi lại mọi điều kiện where, trả mảng rỗng khi await.
   * @returns truy vấn giả
   */
  function fakeQuery(): Record<string, unknown> {
    const query: Record<string, unknown> = {
      from: () => query, innerJoin: () => query, leftJoin: () => query, orderBy: () => query, limit: () => query,
      where: (condition: unknown) => {
        analyticsWhere(condition);

        return query;
      },
      as: () => ({ id: sql`id`, position: sql`episode_position` }),
      then: (resolve: (rows: unknown[]) => unknown) => resolve([]),
    };

    return query;
  }

  return { db: () => ({ select: () => fakeQuery() }) };
});

import AnalyticsPage from "./analytics/page";

beforeEach(() => {
  vi.resetAllMocks();
  videoCards.mockResolvedValue([]);
});

async function renderRoute(page: ReactNode) {
  const html = await renderToReadableStream(page);
  await html.allReady;
}

describe("Studio route streaming", () => {
  it.each([
    { boundaries: 1, route: "Analytics", open: () => AnalyticsPage() },
  ])("defers $route request data until rendering the page", async ({ open, boundaries }) => {
    const page = await open();
    expect(connection).not.toHaveBeenCalled();
    const request = Promise.withResolvers<void>();
    connection.mockImplementation(() => request.promise);
    const html = await renderToReadableStream(page);
    try {
      const shell = await html.getReader().read();
      expect(new TextDecoder().decode(shell.value)).toContain("Đang tải");
      expect(connection).toHaveBeenCalledTimes(boundaries);
    } finally {
      request.resolve();
      await html.allReady;
    }
  });
});

/**
 * Câu SQL của truy vấn danh sách video đã đăng (điều kiện có cột kênh của bộ truyện).
 * @returns câu SQL và tham số
 */
function publishedEpisodesStatement() {
  const statements = analyticsWhere.mock.calls.map(([condition]) => new PgDialect().sqlToQuery(condition));

  return statements.find((statement) => statement.sql.includes('"series"."channel"'));
}

describe("Studio channel scope", () => {
  it.each(["lich-su", "chuyen-doi", "all", "main"])("trang Kênh luôn đọc đúng các kênh đang chạy, không theo cookie kênh %s", async (channel) => {
    cookie.mockReturnValue({ value: channel });
    await renderRoute(await AnalyticsPage());
    const statement = publishedEpisodesStatement();

    expect(statement?.sql).toContain('"series"."channel" in ($1, $2, $3, $4)');
    expect(statement?.sql).toContain('"videos"."youtube_video_id" is not null');
    expect(statement?.params).toEqual(["chuyen-doi", "lich-su", "bong-da", "trinh-tham"]);
  });
});
