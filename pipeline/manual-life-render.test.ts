import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";
import { defaultEdl, shotIdOf } from "@/lib/crew/edl";
import { lifeManualChanges, renderManualLife } from "./manual-life-render";

const mocks = vi.hoisted(() => ({
  rerender: vi.fn(async () => "/tmp/changed-body.mp4"),
  makeLifeRerender: vi.fn(),
  ffmpeg: vi.fn(async () => undefined),
  restoreManualInput: vi.fn(),
  review: vi.fn(async ({ file }: { file: string }) => ({ file })),
  generateJson: vi.fn(),
  patchEdl: vi.fn(),
  approvedTracksByMood: vi.fn(async () => ({})),
}));

vi.mock("./music-tracks", async (load) => ({
  ...await load<typeof import("./music-tracks")>(),
  approvedTracksByMood: mocks.approvedTracksByMood,
}));

vi.mock("@/lib/ai", async (load) => ({
  ...await load<typeof import("@/lib/ai")>(),
  textProvider: () => ({ generateJson: mocks.generateJson }),
}));
vi.mock("./crew/film-editor", async (load) => ({ ...await load<typeof import("./crew/film-editor")>(), patchEdl: mocks.patchEdl }));
vi.mock("./life-revision", () => ({ makeLifeRerender: mocks.makeLifeRerender }));
vi.mock("./manual-source", () => ({ restoreManualInput: mocks.restoreManualInput }));
vi.mock("./crew/revision", () => ({ runQcAndRevise: mocks.review }));
vi.mock("./release", () => ({ fitForRelease: async (file: string) => file }));
vi.mock("./ffmpeg", async (importOriginal) => ({
  ...await importOriginal<typeof import("./ffmpeg")>(),
  ffmpeg: mocks.ffmpeg,
  duration: vi.fn(async () => 20),
}));

const shots = [
  { id: shotIdOf(0), start: 0, end: 10 },
  { id: shotIdOf(1), start: 10, end: 20 },
];

it("distinguishes body-only edit groups from edits to the mix", () => {
  const edl = defaultEdl(shots, "chuyen-doi");
  expect(lifeManualChanges({ edl, shots, seconds: 20, ops: [{ type: "setGrade", shotId: shots[1].id, grade: "night" }] }))
    .toMatchObject({ changedIds: [shots[1].id], musicChanged: false, effectsChanged: false });
  expect(lifeManualChanges({ edl, shots, seconds: 20, ops: [{ type: "addSfx", event: { at: 2, type: "rain", duration: 2, gain: 0.2 } }] }))
    .toMatchObject({ changedIds: [], musicChanged: false, effectsChanged: true });
});

it("keeps camera changes scoped to the addressed shot", () => {
  const edl = defaultEdl(shots, "chuyen-doi");
  const planned = lifeManualChanges({ edl, shots, seconds: 20, ops: [
    { type: "setCamera", shotId: shots[0].id, camera: { move: "hold", zoomFrom: 1, zoomTo: 1 } },
  ] });
  expect(planned.changedIds).toEqual([shots[0].id]);
  expect(planned.draft.edl.shots[1]).toEqual(edl.shots[1]);
});

async function withSavedBody(run: (dir: string) => Promise<void>, manifestOverrides: Record<string, unknown> = {}): Promise<void> {
  const dir = await mkdtemp(path.join(tmpdir(), "test-life-manual-"));
  const manifest = path.join(dir, "source.json");
  mocks.rerender.mockClear();
  mocks.ffmpeg.mockClear();
  mocks.makeLifeRerender.mockReset().mockReturnValue({ rerender: mocks.rerender, dispose: async () => undefined });
  mocks.restoreManualInput.mockReset().mockResolvedValue(manifest);
  try {
    await writeFile(manifest, JSON.stringify({
      version: 1, kind: "chuyen-doi",
      prompts: [{ prompt: "first", action: false }, { prompt: "second", action: false }],
      hasIntro: false, hasBaseMusic: false, hasGeneratedSfx: false, manualMusic: false, manualEffects: false, ...manifestOverrides,
    }));
    await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const savedBody = {
  version: 1 as const, assetId: 123, channel: "chuyen-doi" as const, seconds: 20, bodyOffset: 0,
  shots, edl: defaultEdl(shots, "chuyen-doi"), cues: [],
  bundle: { parts: [{ name: "edit-source-123-0.enc", id: 33 }], iv: "00".repeat(12), tag: "00".repeat(16) },
};

it("dispatches only affected image IDs to the Life group renderer", async () => {
  await withSavedBody(async (dir) => {
    const result = await renderManualLife({
      videoId: 12, title: "Test", dir, source: savedBody, currentAssets: {},
      ops: [{ type: "setGrade", shotId: shots[1].id, grade: "night" }],
    });
    expect(mocks.rerender).toHaveBeenCalledWith([shots[1].id], result.edl);
    expect(mocks.ffmpeg).not.toHaveBeenCalled();
    expect(result.snapshot.body).toBe("/tmp/changed-body.mp4");
    expect(mocks.review).toHaveBeenCalledWith(expect.objectContaining({ manualReview: "whole" }));
  });
});

it("remuxes audio while copying the saved body picture", async () => {
  await withSavedBody(async (dir) => {
    const result = await renderManualLife({
      videoId: 12, title: "Test", dir, source: savedBody, currentAssets: {},
      ops: [{ type: "addSfx", event: { at: 2, type: "rain", duration: 2, gain: 0.2 } }],
    });
    expect(mocks.makeLifeRerender).not.toHaveBeenCalled();
    expect(mocks.ffmpeg).toHaveBeenCalledWith(expect.arrayContaining(["-c:v", "copy"]));
    expect(result.snapshot.manifest.manualEffects).toBe(true);
    expect(mocks.review).toHaveBeenCalledWith(expect.objectContaining({ manualReview: "whole" }));
  });
});

it("uses the owner's note to patch just its valid shot from the saved EDL before QC", async () => {
  await withSavedBody(async (dir) => {
    const note = "Cảnh hai chuyển nhanh quá";
    mocks.generateJson.mockResolvedValueOnce({ shotIds: [shots[1].id, "s9999"] });
    const patched = structuredClone(savedBody.edl);
    patched.shots[0].grade = "fire"; // Model output for a shot the note did not target.
    patched.shots[1].grade = "night";
    mocks.patchEdl.mockResolvedValueOnce({ edl: patched, failed: false });
    const result = await renderManualLife({
      videoId: 12, title: "Test", dir, source: savedBody, currentAssets: {}, ops: [], ownerNote: note,
    });
    expect(result.edl.shots[0]).toEqual(savedBody.edl.shots[0]);
    expect(mocks.rerender).toHaveBeenCalledWith([shots[1].id], result.edl);
    expect(mocks.patchEdl).toHaveBeenCalledWith(expect.objectContaining({
      edl: savedBody.edl, issues: [expect.objectContaining({ shotIds: [shots[1].id], note })],
    }));
    expect(mocks.review).toHaveBeenCalledWith(expect.objectContaining({ context: expect.stringContaining(note) }));
  });
});

it("MUSIC-AI AC-5: dựng tay có nhạc theo EDL dùng bài AI đã duyệt của mood, không rơi về kho Kevin MacLeod", async () => {
  const aiCalm = "/runner/.cache/music/ai-music-chuyen-doi-calm-1.mp3";
  mocks.approvedTracksByMood.mockResolvedValue({ calm: [aiCalm] });
  const source = { ...savedBody, edl: { ...savedBody.edl, music: [{ from: 0, to: 20, mood: "calm", gain: 0.3, swellAt: [], dropAt: [] }] } };
  await withSavedBody(async (dir) => {
    const result = await renderManualLife({
      videoId: 12, title: "Test", dir, source, currentAssets: {},
      ops: [{ type: "addSfx", event: { at: 2, type: "rain", duration: 2, gain: 0.2 } }],
    });
    expect(mocks.approvedTracksByMood).toHaveBeenCalledWith("chuyen-doi");
    const mixArgs = mocks.ffmpeg.mock.calls.flat().flat() as string[];
    expect(mixArgs).toContain(aiCalm);
    expect(mixArgs.some((arg) => arg.includes("pipeline") && arg.includes("music"))).toBe(false);
    expect(result.aiTracksByMood).toEqual({ calm: [aiCalm] });
  }, { manualMusic: true });
  mocks.approvedTracksByMood.mockResolvedValue({});
});
