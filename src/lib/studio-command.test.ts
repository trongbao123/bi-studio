import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it, vi } from "vitest";
import { productionStage, assetLinks, studioProduction } from "./studio-command";

const mockedDb = vi.hoisted(() => ({ select: vi.fn() }));
vi.mock("@/db", () => ({ db: () => mockedDb }));

const queued = { status: "queued" as const, uploadStatus: "none" as const, steps: {} };

describe("productionStage", () => {
  it("shows a recorded active step and reports only its measured progress", () => {
    const step = { state: "run", long: { done: 3, total: 8 }, log: [] };
    expect(productionStage({ ...queued, status: "rendering", steps: { tts: { state: "done", log: [] }, images: step } }))
      .toEqual({ label: "Ảnh cảnh", progress: { done: 3, total: 8 } });
  });

  it("shows actual active rendering over a stale failure from the preceding upload", () => {
    const images = { state: "run", long: { done: 3, total: 8 }, log: [] };
    expect(productionStage({ ...queued, status: "rendering", uploadStatus: "failed", steps: { images } }))
      .toEqual({ label: "Ảnh cảnh", progress: { done: 3, total: 8 } });
  });

  it("does not infer progress from a completed prior render", () => {
    expect(productionStage({ ...queued, steps: { video: { state: "done", log: [] } } }))
      .toEqual({ label: "Chờ sản xuất", progress: null });
  });

  it("prioritizes real upload failures and review states over stale running steps", () => {
    const steps = { video: { state: "run", log: [] } };
    expect(productionStage({ ...queued, status: "ready", uploadStatus: "failed", steps }).label).toBe("Lỗi đăng video");
    expect(productionStage({ ...queued, status: "awaiting_approval", steps }).label).toBe("Chờ duyệt");
    expect(productionStage({ ...queued, status: "failed", waiting: true, steps }).label).toBe("Chờ duyệt");
  });
});

describe("assetLinks", () => {
  it("separates audio from video, thumbnail and upload artifacts", () => {
    const assets = { "long.mp4": 42, "thumbnail.jpg": 6, "narration.m4a": 7 };
    expect(assetLinks(10, assets, "audio").map(({ label }) => label)).toEqual(["Giọng đọc"]);
    expect(assetLinks(10, assets, "video").map(({ label }) => label)).toEqual(["Video dài", "Ảnh bìa"]);
  });

  it("links only canonical assets actually present with their observed version", () => {
    expect(assetLinks(10, { "long.mp4": 42, "owner-revision-test.mp4": 42, "short.mp4": 0, "narration.m4a": 7 }))
      .toEqual([
        { file: "long.mp4", label: "Video dài", href: "/api/videos/10/long.mp4?v=42" },
        { file: "narration.m4a", label: "Giọng đọc", href: "/api/videos/10/narration.m4a?v=7" },
      ]);
  });
});

describe("dashboard preview boundaries", () => {
  it.each([12, 13])("keeps an active film and its job visible behind %s errors", async (errors) => {
    const dialect = new PgDialect();
    const failedFilms = Array.from({ length: errors }, (_, index) => ({
      ...queued, status: "failed", id: index + 2, waiting: false, error: "Render failed",
    }));
    const activeFilm = { ...queued, status: "rendering", id: 1, waiting: false };
    const whereQueries: string[] = [];
    const rankQueries: string[] = [];
    const runningJob = { id: 41, filmId: 1, role: "voice", model: "vieneu", summary: null };

    mockedDb.select.mockImplementation((fields: Record<string, unknown>) => {
      if ("approving" in fields) {
        return { from: () => ({ innerJoin: () => ({ innerJoin: () => ({
          where: async () => [{ films: 1, rendering: 1, projects: 1, approving: 0, attention: errors }],
        }) }) }) };
      }
      if ("filmId" in fields) {
        return { from: () => ({ where: (predicate: SQL) => ({
          orderBy: async () => dialect.sqlToQuery(predicate).params.includes(1) ? [runningJob] : [],
        }) }) };
      }
      return { from: () => ({ innerJoin: () => ({ innerJoin: () => ({
        where: (predicate: SQL) => {
          const { sql } = dialect.sqlToQuery(predicate);
          whereQueries.push(sql);
          let matches = [...failedFilms, activeFilm];
          if (sql.includes("= false")) matches = [activeFilm];
          if (sql.includes("= true")) matches = failedFilms;
          return { orderBy: (priority: SQL) => {
            rankQueries.push(dialect.sqlToQuery(priority).sql);
            return { limit: async (limit: number) => matches.slice(0, limit) };
          } };
        },
      }) }) }) };
    });

    const snapshot = await studioProduction(null);
    expect(snapshot).toMatchObject({
      production: { films: [{ id: 1, jobs: [runningJob] }], truncated: false },
      attention: { films: expect.arrayContaining([{ ...failedFilms[0], jobs: [], stage: { label: "Lỗi sản xuất", progress: null } }]), truncated: errors > 12 },
    });
    expect(snapshot).toHaveProperty("attention.films", expect.arrayContaining([expect.objectContaining({ id: 2 })]));
    expect(snapshot).toHaveProperty("attention.films.length", 12);
    expect(whereQueries).toHaveLength(2);
    expect(rankQueries).toEqual(expect.arrayContaining([expect.stringMatching(/when .*status.*upload_status.*then 0\s+when .*status.*queued.*then 1/)]));
    expect(whereQueries).toEqual(expect.arrayContaining([expect.stringContaining("= false"), expect.stringContaining("= true")]));
  });
});
