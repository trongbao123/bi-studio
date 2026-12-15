import { drizzle } from "drizzle-orm/postgres-js";
import { eq } from "drizzle-orm";
import { RadioScene } from "../../../pipeline/enums/RadioScene.enum";
import postgres from "postgres";
import { expect, it, vi } from "vitest";
import { chapters, crewJobs, series, videos } from "@/db/schema";
import { VisualFormat } from "@/lib/story/enums/VisualFormat.enum";
import { enqueueRadioExport, readRadioExportStatus, type RadioExportSnapshot } from "./export";
import { loadRadioEditor } from "./read";
import { enqueueRadioSuggestion, persistRadioEdit, readRadioHistory } from "./storage";
import { readRadioSuggestion } from "./storage-suggestion";

const localUrl = process.env.RADIO_EDITOR_TEST_DATABASE_URL;
const { connection, dispatch } = vi.hoisted(() => ({ connection: vi.fn(), dispatch: vi.fn() }));
vi.mock("@/db", () => ({ db: connection }));
vi.mock("@/db/transaction", () => ({ withReservedTransaction: (action: (tx: unknown) => unknown) => action(connection()) }));
vi.mock("@/lib/story/videos", () => ({ dispatchCommand: dispatch }));

const restrictions = [
  { patch: { youtubeVideoId: "yt" }, reason: /đã đăng/i },
  { patch: { status: "published" }, reason: /đã đăng/i },
  { patch: { uploadStatus: "scheduled" }, reason: /chờ đăng/i },
  { patch: { uploadStatus: "uploading" }, reason: /đang (đăng|tải)/i },
  { patch: { status: "rendering" }, reason: /đang dựng/i },
  { patch: { pending: true }, reason: /chờ đăng/i },
] as const;

it.skipIf(!localUrl).each(["queue", "expiry", "speech", ...restrictions])("editor transaction %j", async scenario => {
  const client = postgres(localUrl!, { max: 1 });
  const rollback = new Error("rollback fixture");
  try {
    await drizzle(client).transaction(async tx => {
      connection.mockReturnValue(tx);
      dispatch.mockResolvedValue(true);
      const [project] = await tx.insert(series).values({ title: "Local", genre: "Chuyện đời", channel: "chuyen-doi", premise: "", bible: "" }).returning();
      const [chapter] = await tx.insert(chapters).values({ seriesId: project.id, title: "Local", outline: "", number: 1 }).returning();
      const scenes = [0, 1].map(i => ({ i, start: i, end: i+1, prompt: "", text: "Mở cửa.", action: false }));
      const cues = scenes.map(({start,end,text})=>({start,end,text}));
      const [video] = await tx.insert(videos).values({
        chapterId: chapter.id, visualFormat: VisualFormat.RADIO, assets: { "long.mp4": 42 }, durationSec: 2, status: "ready",
        progress: { steps: {}, scenes: { long: scenes, short: [] } },
        meta: { title: "Local", tags: [], description: "", shortTitle: "", shortDescription: "", radioTimeline: { assetId: 42, segments: scenes.map(({ start, end }) => ({ start, end, scene: RadioScene.Village, clipId: null, portraitFile: null })) }, exportCaptions: { assetId:42, cues } },
      }).returning();
      const version = { videoId: video.id, revision: 0, sourceAssetId: 42 };
      if (typeof scenario === "object") {
        const patch = "pending" in scenario.patch ? { meta: { ...video.meta!, renderPublicationPending: true } } : scenario.patch;
        await tx.update(videos).set(patch).where(eq(videos.id, video.id));
        const model = await loadRadioEditor(video.id);
        expect(model?.readOnlyReason).toMatch(scenario.reason);
        expect(model?.editable).toBe(false);
        await expect(persistRadioEdit({ ...version, segmentIndex: 0, change: { kind: "redraw" } })).rejects.toThrow(scenario.reason);
        await expect(enqueueRadioExport(version)).rejects.toThrow(scenario.reason);
        throw rollback;
      }
      if (scenario === "speech") {
        await expect(persistRadioEdit({ ...version, segmentIndex: 1, change: { kind: "speech", cueIndex: 1, text: "Một câu dài hơn nhiều so với khung cho phép" } })).rejects.toThrow(/Lời quá dài cho khung 1 giây, bớt khoảng \d+ chữ/);
        throw rollback;
      }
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
      if (scenario === "expiry") {
        await tx.update(crewJobs).set({ startedAt: new Date(Date.now() - 21 * 60_000) }).where(eq(crewJobs.id, exportId));
        expect((await readRadioExportStatus(video.id))?.status).toBe("failed");
        const [expired] = await tx.select().from(crewJobs).where(eq(crewJobs.id, exportId));
        expect(expired.status).toBe("failed");
        expect(await enqueueRadioExport(selection)).not.toBe(exportId);
      } else {
        const [held] = await tx.select().from(videos).where(eq(videos.id, video.id));
        expect(held.status).toBe("awaiting_approval");
        expect(held.meta?.editorApprovalAssetId).toBe(42);
      }
      throw rollback;
    }).catch(error => { if (error !== rollback) throw error; });
  } finally {
    connection.mockReset();
    dispatch.mockReset();
    await client.end();
  }
});
