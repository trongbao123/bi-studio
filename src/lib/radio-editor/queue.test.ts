import { drizzle } from "drizzle-orm/postgres-js";
import { eq } from "drizzle-orm";
import { RadioScene } from "../../../pipeline/enums/RadioScene.enum";
import postgres from "postgres";
import { expect, it, vi } from "vitest";
import { chapters, crewJobs, series, videos } from "@/db/schema";
import { VisualFormat } from "@/lib/story/enums/VisualFormat.enum";
import { enqueueRadioExport, readRadioExportStatus, type RadioExportSnapshot } from "./export";
import { enqueueRadioSuggestion, persistRadioEdit, readRadioHistory } from "./storage";
import { readRadioSuggestion } from "./storage-suggestion";

const localUrl = process.env.RADIO_EDITOR_TEST_DATABASE_URL;
const { connection, dispatch } = vi.hoisted(() => ({ connection: vi.fn(), dispatch: vi.fn() }));
vi.mock("@/db", () => ({ db: connection }));
vi.mock("@/db/transaction", () => ({ withReservedTransaction: (action: (tx: unknown) => unknown) => action(connection()) }));
vi.mock("@/lib/story/videos", () => ({ dispatchCommand: dispatch }));

it.skipIf(!localUrl)("AC-4/6 hàng đợi từ chối bản cũ, cô lập gợi ý theo video và dựng đúng đoạn bẩn", async () => {
  const client = postgres(localUrl!, { max: 1 });
  const rollback = new Error("rollback fixture");
  try {
    await expect(drizzle(client).transaction(async tx => {
      connection.mockReturnValue(tx);
      dispatch.mockResolvedValue(true);
      const [project] = await tx.insert(series).values({ title: "Local", genre: "Chuyện đời", channel: "chuyen-doi", premise: "", bible: "" }).returning();
      const [chapter] = await tx.insert(chapters).values({ seriesId: project.id, title: "Local", outline: "", number: 1 }).returning();
      const scenes = [0, 1].map(i => ({ i, start: i, end: i+1, prompt: "", text: "Mở cửa.", action: false }));
      const cues = scenes.map(({start,end,text})=>({start,end,text}));
      const [video] = await tx.insert(videos).values({
        chapterId: chapter.id, visualFormat: VisualFormat.RADIO, assets: { "long.mp4": 42 }, durationSec: 2,
        progress: { steps: {}, scenes: { long: scenes, short: [] } },
        meta: { title: "Local", tags: [], description: "", shortTitle: "", shortDescription: "", radioTimeline: { assetId: 42, segments: scenes.map(({ start, end }) => ({ start, end, scene: RadioScene.Village, clipId: null, portraitFile: null })) }, exportCaptions: { assetId:42, cues } },
      }).returning();
      const version = { videoId: video.id, revision: 0, sourceAssetId: 42 };
      await persistRadioEdit({ ...version, segmentIndex: 1, change: { kind: "speech", cueIndex: 1, text: "Khép cửa." } });
      const selection = { ...version, revision: 1, segmentIndex: 1, cueIndex: 1 };
      await expect(enqueueRadioSuggestion({ ...selection, segmentIndex: 0 })).rejects.toThrow();
      const suggestion = await enqueueRadioSuggestion(selection);
      expect(await enqueueRadioSuggestion(selection)).toBe(suggestion);
      expect(await readRadioSuggestion({ videoId: video.id, jobId: suggestion })).toBeNull();
      await expect(readRadioSuggestion({ videoId: video.id+1, jobId: suggestion })).rejects.toThrow();
      await tx.update(crewJobs).set({ status: "done", output: { ...selection, speech: "Khép cửa.", suggestion: "Tôi khép cửa." } }).where(eq(crewJobs.id, suggestion));
      expect(await readRadioSuggestion({ videoId: video.id, jobId: suggestion })).toBe("Tôi khép cửa.");
      expect((await readRadioHistory(video.id)).revision).toBe(1);
      await expect(enqueueRadioExport(version)).rejects.toThrow();
      const exportId = await enqueueRadioExport(selection);
      await expect(enqueueRadioExport(selection)).rejects.toThrow();
      const [job] = await tx.select().from(crewJobs).where(eq(crewJobs.id, exportId));
      expect((job.output as RadioExportSnapshot).segments).toEqual([1]);
      expect(dispatch.mock.calls).toEqual([[`radiosuggest:${suggestion}`], [`radioedit:${exportId}`]]);
      expect(await readRadioExportStatus(video.id)).toMatchObject({ revision: 1, status: "queued" });
      throw rollback;
    })).rejects.toBe(rollback);
  } finally {
    connection.mockReset();
    dispatch.mockReset();
    await client.end();
  }
});
