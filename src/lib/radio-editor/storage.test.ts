import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { expect, it, vi } from "vitest";
import { chapters, series, videos } from "@/db/schema";
import { VisualFormat } from "@/lib/story/enums/VisualFormat.enum";
import { enqueueRadioSuggestion, persistRadioEdit, readRadioHistory, revertRadioEdit } from "./storage";
import { runRadioSuggestion } from "../../../pipeline/radio-editor-suggestion";
import { readRadioSuggestion } from "./storage-suggestion";
import { resolveRadioChanges } from "./storage-types";

const databaseUrl = process.env.RADIO_EDITOR_TEST_DATABASE_URL;
const { database, loadSource } = vi.hoisted(() => ({ database: vi.fn(), loadSource: vi.fn() }));
vi.mock("@/db", () => ({ db: database }));
vi.mock("@/db/transaction", () => ({ withReservedTransaction: (work: (connection: unknown) => unknown) => work(database()) }));
vi.mock("@/lib/story/videos", () => ({ dispatchCommand: vi.fn(async () => true) }));
vi.mock("./storage-ai", () => ({ suggestRadioSpeech: vi.fn(async () => "Gợi ý mới") }));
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
        sourceAssetId: 42, currentAssetId: 42, editable: true, segments: [{ index: 0 }, { index: 1 }], portraits: [],
        cues: [{ start: 0, end: 2, index: 0, segmentIndex: 0, speechText: "Lời cũ", text: "Lời cũ" }],
      });
      const origin = { videoId: video.id, sourceAssetId: 42, revision: 0, segmentIndex: 0 };
      const edit = { ...origin, change: { kind: "speech" as const, cueIndex: 0, text: "Lời mới" } };
      loadSource.mockResolvedValueOnce({ sourceAssetId: 42, editable: false });
      await expect(persistRadioEdit(edit)).rejects.toThrow("timeline khớp bản xuất");
      await expect(persistRadioEdit({ ...edit, segmentIndex: 1 })).rejects.toThrow("không thuộc đoạn");
      await expect(persistRadioEdit({ ...edit, change: { kind: "portrait", assetName: "../other.png" } })).rejects.toThrow("không thuộc video");
      await expect(persistRadioEdit({ ...edit, change: { kind: "clip", clipId: 2147483647 } })).rejects.toThrow("chưa sẵn sàng");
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
      const selection = { ...origin, revision: 2, cueIndex: 0 };
      const jobId = await enqueueRadioSuggestion(selection);
      expect(await enqueueRadioSuggestion(selection)).toBe(jobId);
      expect(await readRadioSuggestion({ videoId: video.id, jobId })).toBeNull();
      await runRadioSuggestion(jobId);
      expect(await readRadioSuggestion({ videoId: video.id, jobId })).toBe("Gợi ý mới");
      expect((await readRadioHistory(video.id)).revision).toBe(2);
      throw rollback;
    })).rejects.toBe(rollback);
  } finally {
    database.mockReset();
    await client.end();
  }
});

it("từ chối sửa lời đọc Chuyện đời trước khi ghi lịch sử", async () => {
  loadSource.mockResolvedValueOnce({ sourceAssetId: 42, editable: true, lifeScenes: true,
    segments: [{ index: 0 }], cues: [{ index: 0, segmentIndex: 0, start: 0, end: 2 }] });
  const edit = { videoId: 7, sourceAssetId: 42, revision: 0, segmentIndex: 0,
    change: { kind: "speech" as const, cueIndex: 0, text: "Lời mới" } };
  await expect(persistRadioEdit(edit)).rejects.toThrow("Video này không có stem nhạc riêng");
});
