import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { expect, it, vi } from "vitest";
import { chapters, series, videos } from "@/db/schema";
import { loadMonitorFacts } from "./monitor/facts-query";

const databaseUrl = process.env.STUDIO_METRICS_TEST_DATABASE_URL;
const { scopedDatabase } = vi.hoisted(() => ({ scopedDatabase: vi.fn() }));
vi.mock("@/db", () => ({ db: scopedDatabase }));

it.skipIf(!databaseUrl)("đọc video đang đăng vào trang Tình trạng", async () => {
  const client = postgres(databaseUrl!, { max: 1 });
  const rollbackFixture = new Error("rollback monitor test fixture");
  try {
    await expect(drizzle(client).transaction(async transaction => {
      scopedDatabase.mockReturnValue(transaction);
      const [project] = await transaction.insert(series).values({ title: "Monitor test", genre: "", premise: "", bible: "" }).returning({ id: series.id });
      const [chapter] = await transaction.insert(chapters).values({ seriesId: project.id, number: 1, title: "Monitor test", outline: "" }).returning({ id: chapters.id });
      const [video] = await transaction.insert(videos).values({ chapterId: chapter.id, status: "ready", uploadStatus: "uploading" }).returning({ id: videos.id });
      const { videos: monitored } = await loadMonitorFacts(new Date());
      expect(monitored.find((row) => row.id === video.id)?.uploadStatus).toBe("uploading");
      throw rollbackFixture;
    })).rejects.toBe(rollbackFixture);
  } finally {
    scopedDatabase.mockReset();
    await client.end();
  }
});
