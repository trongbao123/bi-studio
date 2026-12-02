import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { expect, it, vi } from "vitest";
import { chapters, series, videos } from "@/db/schema";
import { loadStudioMonitor } from "./telemetry";

const databaseUrl = process.env.STUDIO_METRICS_TEST_DATABASE_URL;
const { scopedDatabase } = vi.hoisted(() => ({ scopedDatabase: vi.fn() }));
vi.mock("@/db", () => ({ db: scopedDatabase }));

it.skipIf(!databaseUrl)("counts a ready publication in the active upload bucket", async () => {
  const client = postgres(databaseUrl!, { max: 1 });
  const rollbackFixture = new Error("rollback monitor test fixture");
  try {
    await expect(drizzle(client).transaction(async transaction => {
      scopedDatabase.mockReturnValue(transaction);
      const baseline = await loadStudioMonitor();
      const [project] = await transaction.insert(series).values({ title: "Monitor test", genre: "", premise: "", bible: "" }).returning({ id: series.id });
      const [chapter] = await transaction.insert(chapters).values({ seriesId: project.id, number: 1, title: "Monitor test", outline: "" }).returning({ id: chapters.id });
      await transaction.insert(videos).values({ chapterId: chapter.id, status: "ready", uploadStatus: "uploading" });
      const next = await loadStudioMonitor();
      const previous = baseline.renderCounts.find(bucket => String(bucket.status) === "uploading")?.total ?? 0;
      expect(next.renderCounts.find(bucket => String(bucket.status) === "uploading")?.total).toBe(previous + 1);
      throw rollbackFixture;
    })).rejects.toBe(rollbackFixture);
  } finally {
    scopedDatabase.mockReset();
    await client.end();
  }
});
