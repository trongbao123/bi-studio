import { changedRadioSegments } from "./export-plan";
import { SceneFraming, SceneMotion } from "./enums/SceneCamera.enum";
import { defaultEdl } from "@/lib/crew/edl";
import type { ManualSource } from "@/lib/crew/edl-draft";
import { expect, it } from "vitest";
import { RadioScene } from "../../../pipeline/enums/RadioScene.enum";
import type { RadioEditEntry } from "./storage-types";
import { buildRadioEditorSource, projectRadioEdits } from "./model";

const scenes = [
  { i: 0, start: 0, end: 180, text: "Sân làng.", prompt: "village countryside", action: false },
  { i: 1, start: 180, end: 360, text: "Qua sông.", prompt: "river landscape", action: false },
];
const cues = [
  { start: 0, end: 8, text: "Sân làng." },
  { start: 178, end: 182, text: "Bước chân." },
  { start: 182, end: 188, text: "Qua sông." },
];
const source = {
  videoId: 7, title: "Chuyện làng", assets: { "long.mp4": 72, "narration.m4a": 73, "thumbnail.jpg": 74 },
  durationSec: 360, scenes, radioTimeline: { assetId: 72, segments: scenes.map(scene => ({ start: scene.start, end: scene.end, scene: RadioScene.Village, clipId: 8, portraitFile: null })) }, captions: { assetId: 72, cues }, music: [],
  clips: [{ id: 8, scene: RadioScene.Village, seconds: 20, posterUrl: "p", previewUrl: "v", selectable: true }],
};

it("AC-1 gắn câu vắt qua ranh giới đúng một lần theo thời điểm bắt đầu", () => {
  const model = buildRadioEditorSource(source);
  expect(model.cues.map(cue => cue.segmentIndex)).toEqual([0, 0, 1]);
  expect(model.segments.map(seg => seg.firstLine)).toEqual(["Sân làng.", "Qua sông."]);
  expect(model.videoUrl).toBe("/api/videos/7/long.mp4?v=72");
  expect(model.audioUrl).toBe("/api/videos/7/narration.m4a?v=73");
  expect(model.portraits).toEqual([]);
});

it("AC-3 không gán phụ đề bản cũ hoặc danh sách clip thiếu vị trí vào đoạn hiện tại", () => {
  const model = buildRadioEditorSource({ ...source, radioTimeline: undefined, captions: { assetId: 71, cues } });
  expect(model.cues).toEqual([]);
  expect(model.editable).toBe(false);
  expect(model.segments).toEqual([]);
});

it("AC-1 giữ mốc đoạn khi chỉ có bản thu, không tạo câu theo thời lượng ước tính", () => {
  const model = buildRadioEditorSource({ ...source, assets: { "narration.m4a": 73 }, captions: undefined });
  expect(model.videoUrl).toBeNull();
  expect(model.audioUrl).toContain("narration.m4a");
  expect(model.segments[1].start).toBe(180);
  expect(model.cues).toEqual([]);
});

it("AC-5 đúng nguồn, sửa chữ độc lập và phát hiện đọc lại khi hoàn tác bản đã xuất", () => {
  const original = buildRadioEditorSource(source);
  const speech: RadioEditEntry = {
    sourceAssetId: 72, segmentIndex: 1, revision: 1, undoRevision: null, actor: "studio",
    createdAt: "2026-01-01T00:00:00Z", change: { kind: "speech", cueIndex: 2, text: "Trở lại bến." },
  };
  const caption: RadioEditEntry = { ...speech, revision: 2, change: { kind: "caption", cueIndex: 2, text: "Bến cũ." } };
  const stale: RadioEditEntry = { ...speech, revision: 3, sourceAssetId: 71, change: { kind: "speech", cueIndex: 2, text: "Sai nguồn" } };
  const edits = [speech, caption, stale];
  const draft = projectRadioEdits({ source: original, entries: edits, renderedRevision: 0 });
  expect(draft.segments[1]).toMatchObject({ needsTts: true, firstLine: "Bến cũ." });
  expect(draft.cues[2]).toMatchObject({ speechText: "Trở lại bến.", text: "Bến cũ." });
  expect(projectRadioEdits({ source: original, entries: edits, renderedRevision: 2 }).segments[1].needsTts).toBe(false);
  const undo = { ...speech, revision: 4, undoRevision: 1 };
  const restored = projectRadioEdits({ source: original, entries: [...edits, undo], renderedRevision: 2 });
  expect(restored.segments[1].needsTts).toBe(true);
  expect(restored.cues[2].speechText).toBe("Qua sông.");
  expect(original.cues[2].text).toBe("Qua sông.");
});

it("AC-3 tiến độ lượt dựng lại hoặc thất bại không thể thay timeline của asset còn đang phát", () => {
  const bound = {
    assetId: 72,
    segments: scenes.map(scene => ({ start: scene.start, end: scene.end, scene: RadioScene.Village, clipId: 8, portraitFile: null })),
  };
  const mutable = [{ ...scenes[0], end: 30, text: "Tiến độ lượt sau" }];
  const current = buildRadioEditorSource({ ...source, scenes: mutable, radioTimeline: bound });
  expect(current.editable).toBe(true);
  expect(current.segments.map(seg => seg.end)).toEqual([180, 360]);
  const stale = buildRadioEditorSource({ ...source, scenes: mutable, radioTimeline: { ...bound, assetId: 71 } });
  expect(stale.editable).toBe(false);
  expect(stale.segments.every(seg => seg.clipId === null)).toBe(true);
  expect(stale.cues).toHaveLength(3);
});

it("Chuyện đời dùng ảnh Release và câu trong EDL đúng asset; EDL cũ chỉ cho xem", () => {
  const shots = scenes.map(({ start, end }, i) => ({ start, end, id: `s000${i}` }));
  const lifeSource: ManualSource = { version: 1, assetId: 72, channel: "chuyen-doi", bodyOffset: 0,
    seconds: 360, shots, cues, edl: defaultEdl(shots, "chuyen-doi") };
  const input = { ...source, radioTimeline: undefined, captions: undefined, lifeSource,
    assets: { ...source.assets, "long-img-0.jpg": 100, "long-img-1.jpg": 101 } };
  const model = buildRadioEditorSource(input);
  expect(model).toMatchObject({ lifeScenes: true, editable: true, sourceAssetId: 72 });
  expect(model.cues.map(cue => cue.segmentIndex)).toEqual([0, 0, 1]);
  expect(model.segments[0]).toMatchObject({ portraitFile: "long-img-0.jpg", posterUrl: "/api/videos/7/long-img-0.jpg?v=100" });
  const edit: RadioEditEntry = { sourceAssetId: 72, revision: 1, undoRevision: null, createdAt: "", actor: "studio", segmentIndex: 1,
    change: { kind: "camera", framing: SceneFraming.Close, motion: SceneMotion.Push } };
  const legacy = { ...edit, change: JSON.parse('{"kind":"camera","framing":"Cận mặt","motion":"Lại gần"}') };
  const projected = projectRadioEdits({ source: model, entries: [legacy], renderedRevision: 0 });
  expect(projected.segments[1].camera).toEqual({ framing: "close", motion: "push" });
  const entries = [edit, { ...edit, revision: 2, undoRevision: 1 }];
  expect(changedRadioSegments({ source: model, entries: [edit], afterRevision: 0 })).toEqual([1]);
  expect(changedRadioSegments({ source: model, entries, afterRevision: 0 })).toEqual([]);
  expect(changedRadioSegments({ source: model, entries, afterRevision: 1 })).toEqual([1]);
  const obsolete = buildRadioEditorSource({ ...input, lifeSource: { ...lifeSource, assetId: 71 } });
  expect(obsolete.editable).toBe(false);
  expect(obsolete.cues).toEqual([]);
  expect(obsolete.segments).toHaveLength(2);
});
