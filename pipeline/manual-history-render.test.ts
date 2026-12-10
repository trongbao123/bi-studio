import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";
import { defaultEdl, shotIdOf } from "@/lib/crew/edl";
import type { ManualSource } from "@/lib/crew/edl-draft";
import { renderManualHistory } from "./manual-history-render";

const workers = vi.hoisted(() => ({
  prepare: vi.fn(),
  restore: vi.fn(),
  rerender: vi.fn(async () => "/tmp/history-revised.mp4"),
  review: vi.fn(async () => ({ file: "/tmp/history-revised.mp4" })),
  rerenderInput: vi.fn(),
  approvedTracksByMood: vi.fn(),
}));

vi.mock("./music-tracks", async (load) => ({
  ...await load<typeof import("./music-tracks")>(),
  approvedTracksByMood: workers.approvedTracksByMood,
}));

vi.mock("./owner-return-edl", async (load) => ({
  ...await load<typeof import("./owner-return-edl")>(),
  prepareOwnerReturnEdl: workers.prepare,
}));
vi.mock("./manual-source", () => ({ restoreManualInput: workers.restore }));
vi.mock("./history-render", () => ({ realRenderers: vi.fn() }));
vi.mock("./history-revision", () => ({
  makeHistoryRedraw: vi.fn(),
  historyShotMediaFiles: () => () => [],
  makeHistoryRerender: (input: { sceneFiles: string[] }) => {
    workers.rerenderInput(input);
    return { rerender: workers.rerender, currentSceneFiles: () => input.sceneFiles, currentMotion: () => new Map() };
  },
}));
vi.mock("./crew/revision", () => ({ runQcAndRevise: workers.review }));

it("reuses the saved History timeline to apply the owner note before automated QC", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "test-history-owner-return-"));
  try {
    const shots = [{ id: shotIdOf(0), start: 0, end: 5 }, { id: shotIdOf(1), start: 5, end: 10 }];
    const original = defaultEdl(shots, "lich-su");
    const source: ManualSource = {
      version: 1, assetId: 123, channel: "lich-su", seconds: 10, bodyOffset: 0,
      shots, edl: original, cues: [],
      bundle: { parts: [{ name: "edit-source-123-0.enc", id: 33 }], iv: "00".repeat(12), tag: "00".repeat(16) },
    };
    const manifest = path.join(dir, "source.json");
    await writeFile(manifest, JSON.stringify({
      version: 1, kind: "lich-su", baseline: original, places: [], engine: "local",
      shots: shots.map(({ start, end }, index) => ({
        kind: "card", from: index, to: index, camera: "hold", sfx: [], start, end,
      })),
    }));
    workers.restore.mockResolvedValueOnce(manifest);
    const edl = structuredClone(original);
    edl.shots[1].grade = "night";
    workers.prepare.mockResolvedValueOnce({ edl, changedIds: [shots[1].id] });
    const note = "Cảnh hai nên tối hơn";
    const result = await renderManualHistory({
      videoId: 12, title: "Test", dir, source, currentAssets: { "edit-source-123-0.enc": 33 }, ops: [], ownerNote: note,
    });
    expect(workers.prepare).toHaveBeenCalledWith({ source, note });
    expect(workers.rerender).toHaveBeenCalledWith([shots[1].id], edl);
    expect(result.edl).toEqual(edl);
    expect(result.motion.size).toBe(0);
    expect(result.sceneFiles[0]).toBe(path.join(dir, "picture-0.mp4"));
    expect(workers.review).toHaveBeenCalledWith(expect.objectContaining({ context: expect.stringContaining(note), edl }));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it("MUSIC-AI AC-5: dựng tay giữ bài AI đã duyệt — tải bảng một lần, truyền vào dựng lại và trả lên để ghi công khớp", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "test-history-manual-music-"));
  try {
    const shots = [{ id: shotIdOf(0), start: 0, end: 5 }, { id: shotIdOf(1), start: 5, end: 10 }];
    const original = defaultEdl(shots, "lich-su");
    const source: ManualSource = {
      version: 1, assetId: 123, channel: "lich-su", seconds: 10, bodyOffset: 0, shots, edl: original, cues: [],
      bundle: { parts: [{ name: "edit-source-123-0.enc", id: 33 }], iv: "00".repeat(12), tag: "00".repeat(16) },
    };
    const manifest = path.join(dir, "source.json");
    await writeFile(manifest, JSON.stringify({
      version: 1, kind: "lich-su", baseline: original, places: [], engine: "local",
      shots: shots.map(({ start, end }, index) => ({ kind: "card", from: index, to: index, camera: "hold", sfx: [], start, end })),
    }));
    workers.restore.mockResolvedValueOnce(manifest);
    const table = { calm: ["/runner/.cache/music/ai-music-lich-su-calm-1.mp3"] };
    workers.approvedTracksByMood.mockResolvedValueOnce(table);
    workers.rerenderInput.mockClear();
    workers.approvedTracksByMood.mockClear();
    const edl = structuredClone(original);
    edl.shots[1].grade = "night";
    workers.prepare.mockResolvedValueOnce({ edl, changedIds: [shots[1].id] });
    const result = await renderManualHistory({
      videoId: 12, title: "Test", dir, source, currentAssets: { "edit-source-123-0.enc": 33 }, ops: [], ownerNote: "Cảnh hai tối hơn",
    });
    expect(workers.approvedTracksByMood).toHaveBeenCalledTimes(1);
    expect(workers.approvedTracksByMood).toHaveBeenCalledWith("lich-su");
    expect(workers.rerenderInput).toHaveBeenCalledWith(expect.objectContaining({ aiTracksByMood: table }));
    expect(result.aiTracksByMood).toEqual(table);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
