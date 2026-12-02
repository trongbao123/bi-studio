import { PgDialect } from "drizzle-orm/pg-core";
import { HIDDEN_CHANNELS } from "@/lib/channel-filter";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { cookie, videoCards, analyticsWhere } = vi.hoisted(() => ({
  cookie: vi.fn(),
  videoCards: vi.fn(),
  analyticsWhere: vi.fn(),
}));

vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: cookie }) }));
vi.mock("@/lib/studio", () => ({ videoCards }));
vi.mock("@/lib/youtube-stats", () => ({ readStatsSnapshot: async () => ({ videos: {} }) }));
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

beforeEach(() => {
  vi.resetAllMocks();
  videoCards.mockResolvedValue([]);
  analyticsWhere.mockReturnValue({ orderBy: () => ({ limit: async () => [] }) });
});

describe("Studio channel scope", () => {
  it.each(["lich-su", "chuyen-doi"])("passes selected channel %s to the production episode query", async (channel) => {
    cookie.mockReturnValue({ value: channel });
    await PipelinePage({ searchParams: Promise.resolve({ q: " tập 2 ", page: "2" }), params: Promise.resolve({}) });
    expect(videoCards).toHaveBeenCalledWith({ channel, q: "tập 2", offset: 30, limit: 31 });
  });

  it.each(["lich-su", "chuyen-doi"])("applies selected channel %s alongside publication conditions in Analytics", async (channel) => {
    cookie.mockReturnValue({ value: channel });
    await AnalyticsPage();
    const statement = new PgDialect().sqlToQuery(analyticsWhere.mock.calls[0][0]);
    expect(statement.sql).toContain('"series"."channel" = $1');
    expect(statement.sql).toContain('"videos"."youtube_video_id" is not null');
    expect(statement.params).toEqual([channel]);
  });

  it("excludes the hidden legacy channel when Analytics is set to all channels", async () => {
    cookie.mockReturnValue({ value: "all" });
    await AnalyticsPage();
    const statement = new PgDialect().sqlToQuery(analyticsWhere.mock.calls[0][0]);
    expect(statement.sql).toContain('"series"."channel" not in ($1)');
    expect(statement.params).toEqual([...HIDDEN_CHANNELS]);
  });
});
