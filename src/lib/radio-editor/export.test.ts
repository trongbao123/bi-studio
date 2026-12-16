import { beforeEach, expect, it, vi } from "vitest";
import { crewJobs, videos } from "@/db/schema";
import { VisualFormat } from "@/lib/story/enums/VisualFormat.enum";
import { RadioScene } from "../../../pipeline/enums/RadioScene.enum";
import { buildRadioEditorSource } from "./model";
import { enqueueRadioExport } from "./export";

const mocks = vi.hoisted(() => ({ source: vi.fn(), history: vi.fn(), dispatch: vi.fn(), transact: vi.fn(), db: vi.fn() }));
vi.mock("@/db", () => ({ db: mocks.db }));
vi.mock("@/db/transaction", () => ({ withReservedTransaction: mocks.transact }));
vi.mock("@/lib/story/videos", () => ({ dispatchCommand: mocks.dispatch }));
vi.mock("./read", () => ({ loadRadioEditorSource: mocks.source }));
vi.mock("./storage", () => ({ readRadioHistory: mocks.history }));

beforeEach(() => vi.clearAllMocks());

it.each([VisualFormat.RADIO, VisualFormat.SCENES, null])("AC-6 queues one immutable job under lock for format %s", async visualFormat => {
  const assets = { "long.mp4": 18, "narration.m4a": 29 };
  const segments = [0, 1].map(i => ({ start: i * 4, end: (i + 1) * 4, scene: RadioScene.Village, clipId: null, portraitFile: null }));
  const source = buildRadioEditorSource({ videoId: 1, title: "Chuyện làng", assets, durationSec: 8, scenes: [], clips: [], music: [],
    radioTimeline: { assetId: 18, segments }, captions: { assetId: 18, cues: [{ start: 5, end: 7, text: "Lời gốc." }] } });
  mocks.source.mockResolvedValue({ ...source, lifeScenes: visualFormat !== VisualFormat.RADIO });
  const edit = { revision: 1, segmentIndex: 1, sourceAssetId: 18, change: { kind: "caption", cueIndex: 0, text: "Lời mới." }, undoRevision: null };
  mocks.history.mockResolvedValue({ revision: 1, entries: [edit] });
  const video = { id: 1, visualFormat, status: "awaiting_approval", uploadStatus: "none", assets };
  const inserted = vi.fn().mockReturnValue({ returning: async () => [{ id: 91 }] });
  const db = {
    select: () => ({ from: (table: unknown) => ({ where: () => ({
      for: async () => table === videos ? [video] : [],
      orderBy: () => ({ limit: async () => [] }), limit: async () => [],
    }) }) }),
    update: () => ({ set: () => ({ where: async () => [] }) }),
    insert: (table: unknown) => { expect(table).toBe(crewJobs); return { values: inserted }; },
  };
  mocks.db.mockReturnValue(db);
  mocks.transact.mockImplementation((work: (tx: typeof db) => Promise<unknown>) => work(db));
  mocks.dispatch.mockResolvedValue(true);
  expect(await enqueueRadioExport({ videoId: 1, revision: 1 })).toBe(91);
  expect(inserted).toHaveBeenCalledWith(expect.objectContaining({
    status: "queued", output: expect.objectContaining({ currentAssetId: 18, revision: 1, segments: [1], edits: [edit] }),
  }));
  expect(mocks.dispatch).toHaveBeenCalledExactlyOnceWith("radioedit:91");
  mocks.dispatch.mockClear();
  await expect(enqueueRadioExport({ videoId: 1, revision: 0 })).rejects.toThrow("Bản nháp đã đổi");
  expect(mocks.dispatch).not.toHaveBeenCalled();
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.dispatch.mockRejectedValueOnce(new Error("Không gọi được GitHub Actions: 422 secret-prompt"));
  try {
    await expect(enqueueRadioExport({ videoId: 1, revision: 1 })).rejects.toThrow("Chưa gửi được");
    expect(JSON.stringify(logged.mock.calls)).toContain("422");
    expect(JSON.stringify(logged.mock.calls)).not.toContain("secret-prompt");
  } finally { logged.mockRestore(); }
});
