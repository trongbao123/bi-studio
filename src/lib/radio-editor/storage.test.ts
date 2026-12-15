import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { expect, it, vi } from "vitest";
import { chapters, series, videos } from "@/db/schema";
import { VisualFormat } from "@/lib/story/enums/VisualFormat.enum";
import { persistRadioEdit, readRadioHistory, revertRadioEdit } from "./storage";
import { resolveRadioChanges } from "./storage-types";

const databaseUrl = process.env.RADIO_EDITOR_TEST_DATABASE_URL;
const { database, loadSource } = vi.hoisted(() => ({ database: vi.fn(), loadSource: vi.fn() }));
vi.mock("@/db", () => ({ db: database }));
vi.mock("./read", () => ({ loadRadioEditorSource: loadSource }));

it.skipIf(!databaseUrl)("AC-5 ghi, chống ghi đè, hoàn tác trong giao dịch thật", async () => {
  const client = postgres(databaseUrl!, { max: 1 });
  const rollback = new Error("rollback test");
  try {
    await expect(drizzle(client).transaction(async transaction => {
      database.mockReturnValue(transaction);
      const [project] = await transaction.insert(series).values({ title: "Test", genre: "", premise: "", bible: "" }).returning();
      const [chapter] = await transaction.insert(chapters).values({ seriesId: project.id, number: 1, title: "Test", outline: "" }).returning();
      const [video] = await transaction.insert(videos).values({ chapterId: chapter.id, visualFormat: VisualFormat.RADIO, assets: { "long.mp4": 42 } }).returning();
      loadSource.mockResolvedValue({
        sourceAssetId: 42, currentAssetId: 42, segments: [{ index: 0 }],
        cues: [{ index: 0, segmentIndex: 0, speechText: "Lời cũ", text: "Lời cũ" }],
      });
      const origin = { videoId: video.id, sourceAssetId: 42, revision: 0, segmentIndex: 0 };
      const edit = { ...origin, change: { kind: "speech" as const, cueIndex: 0, text: "Lời mới" } };
      await persistRadioEdit(edit);
      await expect(persistRadioEdit(edit)).rejects.toThrow();
      await expect(revertRadioEdit({ ...origin, revision: 1, sourceAssetId: 12 })).rejects.toThrow();
      const draft = await readRadioHistory(video.id);
      expect(draft.revision).toBe(1);
      expect(resolveRadioChanges(draft.entries)[0].change).toEqual(edit.change);
      await revertRadioEdit({ ...origin, revision: 1 });
      const reverted = await readRadioHistory(video.id);
      expect(reverted.entries).toHaveLength(2);
      expect(resolveRadioChanges(reverted.entries)).toEqual([]);
      throw rollback;
    })).rejects.toBe(rollback);
  } finally {
    database.mockReset();
    await client.end();
  }
});
