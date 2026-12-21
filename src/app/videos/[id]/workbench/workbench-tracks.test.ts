import { describe, expect, it } from "vitest";
import { RadioScene } from "../../../../../pipeline/enums/RadioScene.enum";
import type { RadioEditorCue, RadioEditorModel, RadioEditorSegment } from "@/lib/radio-editor/types";
import { SegmentState } from "@/lib/storyboard/enums/SegmentState.enum";
import type { TimelineCell } from "@/lib/storyboard/storyboard.types";
import type { TimelineModel } from "../timeline/timeline-data";
import { summarizeRetell, toWorkbenchTracks } from "./workbench-tracks";

/** Đoạn Chuyện đời tối thiểu. */
function editorSegment(index: number, overrides: Partial<RadioEditorSegment> = {}): RadioEditorSegment {
  return {
    index, start: index * 10, end: (index + 1) * 10, scene: RadioScene.House, clipId: null,
    posterUrl: `/poster/${index}.jpg`, firstLine: `Câu đầu ${index}`, portraitFile: null, needsTts: false, ...overrides,
  };
}

/** Câu Chuyện đời tối thiểu thuộc đoạn `segmentIndex`. */
function editorCue(index: number, segmentIndex: number): RadioEditorCue {
  return { index, segmentIndex, start: index * 5, end: (index + 1) * 5, text: `Câu ${index}`, speechText: `Câu ${index}` };
}

/** Mô hình biên tập Chuyện đời với các đoạn và câu cho trước. */
function editorModel(segments: RadioEditorSegment[], cues: RadioEditorCue[]): RadioEditorModel {
  return {
    lifeScenes: true, editable: true, readOnlyReason: null, videoId: 12, title: "Mẹ tôi", duration: 5400,
    videoUrl: "/long.mp4", audioUrl: null, music: ["Bản nhạc A"], segments, cues, clips: [], portraits: [],
    sourceAssetId: 81, currentAssetId: 81, effects: [{ at: 3, duration: 1, type: "door" }],
  };
}

/** Ô storyboard tối thiểu. */
function cell(i: number, state: SegmentState, frame: TimelineCell["frame"]): TimelineCell {
  return { i, start: i * 20, end: (i + 1) * 20, text: `Lời đoạn ${i}`, state, frame };
}

/** Dải storyboard của kênh khác. */
function timelineModel(cells: TimelineCell[], overrides: Partial<TimelineModel> = {}): TimelineModel {
  return { cells, sprite: null, isFramesMissing: false, ...overrides };
}

describe("toWorkbenchTracks — Chuyện đời có EDL", () => {
  const editor = editorModel(
    [editorSegment(0), editorSegment(1, { needsTts: true }), editorSegment(2)],
    [editorCue(0, 0), editorCue(1, 1), editorCue(2, 1), editorCue(3, 2)],
  );
  const tracks = toWorkbenchTracks({ editor, timeline: timelineModel([]), durationSec: null });

  it("AC-9 đoạn lấy từ model: mốc, poster, nhãn là câu đầu, có mốc giờ", () => {
    expect(tracks.segments).toHaveLength(3);
    expect(tracks.segments[1]).toMatchObject({ index: 1, start: 10, end: 20, label: "Câu đầu 1", posterUrl: "/poster/1.jpg", hasTimecode: true });
    expect(tracks.duration).toBe(5400);
  });

  it("AC-11 cue thuộc đoạn needsTts thì cũng needsTts (cam), đoạn khác thì không", () => {
    const flags = tracks.cues.map(({ index, needsTts }) => [index, needsTts]);

    expect(flags).toEqual([[0, false], [1, true], [2, true], [3, false]]);
    expect(tracks.segments.map(({ needsTts }) => needsTts)).toEqual([false, true, false]);
  });

  it("AC-12 nhạc và tiếng động lấy từ model, không báo thiếu khung hình", () => {
    expect(tracks.music).toEqual(["Bản nhạc A"]);
    expect(tracks.effects).toEqual([{ at: 3, duration: 1, type: "door" }]);
    expect(tracks.isFramesMissing).toBe(false);
    expect(tracks.spriteUrl).toBeNull();
  });
});

describe("toWorkbenchTracks — kênh khác (storyboard)", () => {
  const sprite = { url: "/api/videos/7/storyboard.jpg?v=3", cols: 2, rows: 1 };
  const cells = [cell(0, SegmentState.Done, { col: 0, row: 0 }), cell(1, SegmentState.Run, { col: 1, row: 0 }), cell(2, SegmentState.Wait, null)];

  it("AC-9 ô thành đoạn: khung hình từ sprite, trạng thái giữ nguyên, lời đoạn làm nhãn, cue rỗng", () => {
    const tracks = toWorkbenchTracks({ editor: null, timeline: timelineModel(cells, { sprite }), durationSec: 60 });

    expect(tracks.cues).toEqual([]);
    expect(tracks.segments.map(({ state }) => state)).toEqual([SegmentState.Done, SegmentState.Run, SegmentState.Wait]);
    expect(tracks.segments[0].label).toBe("Lời đoạn 0");
    expect(tracks.segments[0].frame).toMatchObject({ backgroundImage: "var(--storyboard)" });
    expect(tracks.segments[2].frame).toBeUndefined();
    expect(tracks.spriteUrl).toBe(sprite.url);
    expect(tracks.duration).toBe(60);
  });

  it("AC-36 thiếu chỉ mục khung hình -> cờ isFramesMissing, không có khung giả", () => {
    const tracks = toWorkbenchTracks({ editor: null, timeline: timelineModel(cells, { isFramesMissing: true }), durationSec: 60 });

    expect(tracks.isFramesMissing).toBe(true);
    expect(tracks.segments.every(({ frame }) => frame === undefined)).toBe(true);
    expect(tracks.spriteUrl).toBeNull();
  });

  it("không biết thời lượng -> lấy mốc kết thúc của ô cuối", () => {
    const tracks = toWorkbenchTracks({ editor: null, timeline: timelineModel(cells), durationSec: null });

    expect(tracks.duration).toBe(60);
  });

  it("ô ước lượng chưa có mốc giờ -> hasTimecode false", () => {
    const placeholder: TimelineCell = { i: 0, start: 0, end: 0, text: "", state: SegmentState.Wait, frame: null };
    const tracks = toWorkbenchTracks({ editor: null, timeline: timelineModel([placeholder]), durationSec: null });

    expect(tracks.segments[0].hasTimecode).toBe(false);
    expect(tracks.duration).toBe(0);
  });

  it("AC-12 nhạc truyền vào được giữ, mặc định rỗng", () => {
    const withMusic = toWorkbenchTracks({ editor: null, timeline: timelineModel(cells), durationSec: 60, music: ["Bản B"] });

    expect(withMusic.music).toEqual(["Bản B"]);
    expect(toWorkbenchTracks({ editor: null, timeline: timelineModel(cells), durationSec: 60 }).music).toEqual([]);
  });
});

describe("toWorkbenchTracks — không có đoạn", () => {
  it("AC-34 Chuyện đời 0 đoạn và kênh khác 0 ô đều trả mô hình rỗng hợp lệ", () => {
    const life = toWorkbenchTracks({ editor: editorModel([], []), timeline: timelineModel([]), durationSec: null });
    const other = toWorkbenchTracks({ editor: null, timeline: timelineModel([]), durationSec: null });

    for (const tracks of [life, other]) {
      expect(tracks.segments).toEqual([]);
      expect(tracks.cues).toEqual([]);
      expect(Number.isFinite(tracks.duration)).toBe(true);
    }
    expect(other.duration).toBe(0);
  });

  it("edge 2 thời lượng âm hoặc không hữu hạn quy về 0", () => {
    const tracks = toWorkbenchTracks({ editor: null, timeline: timelineModel([]), durationSec: Number.NaN });

    expect(tracks.duration).toBe(0);
  });
});

describe("summarizeRetell", () => {
  it("AC-25 đếm câu và đoạn cần đọc lại", () => {
    const editor = editorModel(
      [editorSegment(0), editorSegment(1, { needsTts: true }), editorSegment(2, { needsTts: true })],
      [editorCue(0, 0), editorCue(1, 1), editorCue(2, 1), editorCue(3, 2)],
    );
    const tracks = toWorkbenchTracks({ editor, timeline: timelineModel([]), durationSec: null });

    expect(summarizeRetell(tracks)).toEqual({ cueCount: 3, segmentIndexes: [1, 2] });
  });

  it("không có gì cần đọc lại -> rỗng", () => {
    const tracks = toWorkbenchTracks({ editor: null, timeline: timelineModel([]), durationSec: null });

    expect(summarizeRetell(tracks)).toEqual({ cueCount: 0, segmentIndexes: [] });
  });
});
