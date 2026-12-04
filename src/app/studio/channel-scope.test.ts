import { PgDialect } from "drizzle-orm/pg-core";
import { createElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { HIDDEN_CHANNELS } from "@/lib/channel-filter";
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
vi.mock("@/lib/youtube-stats", () => ({ currentPublicationMeta: null, currentLegacyShort: null, RECENT_PUBLISHED_EPISODES_PER_CHANNEL: 50, readStatsSnapshot: async () => ({ videos: {} }) }));
vi.mock("@/db", () => ({
  db: () => ({
    select: () => ({
      from: () => ({
        innerJoin: () => ({ innerJoin: () => ({ where: analyticsWhere }) }),
      }),
    }),
  }),
}));

import AnalyticsPage from "./analytics/page";
import PipelinePage from "./pipeline/page";
import ResourcesPage from "./resources/page";

beforeEach(() => {
  vi.resetAllMocks();
  videoCards.mockResolvedValue([]);
  analyticsWhere.mockReturnValue({ orderBy: () => ({ limit: async () => [] }) });
});

async function renderRoute(page: ReactNode) {
  const html = await renderToReadableStream(page);
  await html.allReady;
}

const pipelineProps = {
  searchParams: Promise.resolve({ q: " tập 2 ", page: "2" }),
  params: Promise.resolve({}),
};

describe("Studio route streaming", () => {
  it.each([
    { boundaries: 1, route: "Analytics", open: () => AnalyticsPage() },
    { boundaries: 1, route: "Resources", open: () => ResourcesPage() },
    { boundaries: 1, route: "Pipeline", open: () => PipelinePage(pipelineProps) },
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

describe("Studio channel scope", () => {
  it.each(["lich-su", "chuyen-doi"])("passes selected channel %s to the production episode query", async (channel) => {
    cookie.mockReturnValue({ value: channel });
    await renderRoute(await PipelinePage(pipelineProps));
    expect(videoCards).toHaveBeenCalledWith({ channel, q: "tập 2", offset: 30, limit: 31 });
  });

  it.each(["lich-su", "chuyen-doi"])("applies selected channel %s alongside publication conditions in Analytics", async (channel) => {
    cookie.mockReturnValue({ value: channel });
    await renderRoute(await AnalyticsPage());
    const statement = new PgDialect().sqlToQuery(analyticsWhere.mock.calls[0][0]);
    expect(statement.sql).toContain('"series"."channel" = $1');
    expect(statement.sql).toContain('"videos"."youtube_video_id" is not null');
    expect(statement.params).toEqual([channel]);
  });

  it("excludes the hidden legacy channel when Analytics is set to all channels", async () => {
    cookie.mockReturnValue({ value: "all" });
    await renderRoute(await AnalyticsPage());
    const statement = new PgDialect().sqlToQuery(analyticsWhere.mock.calls[0][0]);
    expect(statement.sql).toContain('"series"."channel" not in ($1)');
    expect(statement.params).toEqual([...HIDDEN_CHANNELS]);
  });
});
