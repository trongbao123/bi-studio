import { expect, it } from "vitest";
import { RadioScene } from "../../../pipeline/enums/RadioScene.enum";
import { buildRadioEditorSource } from "./model";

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
  durationSec: 360, scenes, clipIds: [8, 8], captions: { assetId: 72, cues }, music: [],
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
  const model = buildRadioEditorSource({ ...source, clipIds: [8], captions: { assetId: 71, cues } });
  expect(model.cues).toEqual([]);
  expect(model.segments.map(seg => seg.clipId)).toEqual([null, null]);
});

it("AC-1 giữ mốc đoạn khi chỉ có bản thu, không tạo câu theo thời lượng ước tính", () => {
  const model = buildRadioEditorSource({ ...source, assets: { "narration.m4a": 73 }, captions: undefined });
  expect(model.videoUrl).toBeNull();
  expect(model.audioUrl).toContain("narration.m4a");
  expect(model.segments[1].start).toBe(180);
  expect(model.cues).toEqual([]);
});
