import { RadioScene } from "../../../pipeline/enums/RadioScene.enum";
import { expect, it } from "vitest";
import { buildRadioEditorSource } from "./model";
import type { RadioEditEntry } from "./storage-types";
import { changedRadioSegments, dirtyRadioSegments } from "./export-plan";

it("AC-6 queues each changed segment once, including an undo after the last completed export", () => {
  const entries = [
    { revision: 6, segmentIndex: 3 }, { revision: 5, segmentIndex: 1 },
    { revision: 4, segmentIndex: 3 }, { revision: 2, segmentIndex: 0 },
  ];
  expect(dirtyRadioSegments({ entries, afterRevision: 2 })).toEqual([1, 3]);
  expect(dirtyRadioSegments({ entries, afterRevision: 6 })).toEqual([]);
});

it("AC-6 bỏ qua các thao tác hoàn tác trở về đúng nội dung của bản đang phát", () => {
  const source = buildRadioEditorSource({
    videoId: 3, title: "Thử", durationSec: 8, assets: { "long.mp4": 7 }, clips: [], music: [],
    scenes: [{ i: 0, start: 0, end: 8, text: "Chào.", prompt: "", action: false }],
    captions: { assetId: 7, cues: [{ start: 0, end: 8, text: "Chào." }] },
  });
  const a: RadioEditEntry = { revision: 1, sourceAssetId: 7, segmentIndex: 0, change: { kind: "caption", cueIndex: 0, text: "Chào bà." }, actor: "studio", createdAt: "", undoRevision: null };
  const b: RadioEditEntry = { ...a, revision: 2, change: { kind: "caption", cueIndex: 0, text: "Chào ông." } };
  expect(changedRadioSegments({ source, entries: [a, { ...a, revision: 2, undoRevision: 1 }], afterRevision: 0 })).toEqual([]);
  expect(changedRadioSegments({ source, entries: [a, b, { ...b, revision: 3, undoRevision: 2 }], afterRevision: 1 })).toEqual([]);
  expect(changedRadioSegments({ source, entries: [a, b], afterRevision: 1 })).toEqual([0]);
});

it("AC-6 chọn lại chính chân dung đã vẽ không sinh job xuất dư", () => {
  const portrait = "radio-narrator-edit-1.png";
  const source = buildRadioEditorSource({
    videoId: 3, title: "Radio", durationSec: 8, assets: { "long.mp4": 7, [portrait]: 22 }, clips: [], music: [], scenes: [],
    radioTimeline: { assetId: 7, segments: [{ start: 0, end: 8, scene: RadioScene.Village, clipId: null, portraitFile: null }] },
  });
  const a: RadioEditEntry = { revision: 1, sourceAssetId: 7, segmentIndex: 0, change: { kind: "redraw" }, actor: "studio", createdAt: "", undoRevision: null };
  const b: RadioEditEntry = { ...a, revision: 2, change: { kind: "portrait", assetName: portrait } };
  expect(changedRadioSegments({ source, entries: [b, a], afterRevision: 1 })).toEqual([]);
});
