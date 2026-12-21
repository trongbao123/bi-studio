import { describe, expect, it } from "vitest";
import { SegmentState } from "@/lib/storyboard/enums/SegmentState.enum";
import { StageKind } from "./enums/StageKind.enum";
import { countScriptWords, describeStage, markerPercent, narrationUrlOf, playSegmentAvailability, sceneProgressText, stageTag } from "./stage-model";
import type { WorkbenchSegment } from "./workbench-tracks";

/** Đoạn mẫu. */
function segment(index: number, overrides: Partial<WorkbenchSegment> = {}): WorkbenchSegment {
  return { index, start: index * 10, end: index * 10 + 10, label: "Tiệm sửa xe", posterUrl: null, frame: undefined, state: SegmentState.Done, needsTts: false, hasTimecode: true, ...overrides };
}

describe("describeStage", () => {
  it("AC-19 có video -> phát bình thường", () => {
    expect(describeStage({ hasPlayer: true, hasFailed: false, emptyText: "x" }).kind).toBe(StageKind.Playing);
  });

  it("AC-37 chưa có video -> 'Chưa có video để xem' kèm lý do của hộp Việc", () => {
    expect(describeStage({ hasPlayer: false, hasFailed: false, emptyText: "Chưa có bản dựng để xem." }))
      .toEqual({ kind: StageKind.Empty, title: "Chưa có video để xem", hint: "Chưa có bản dựng để xem." });
  });

  it("edge 11 mở video lỗi -> 'Chưa mở được video' kèm hướng dẫn; timeline vẫn dùng được", () => {
    const view = describeStage({ hasPlayer: true, hasFailed: true, emptyText: "x" });

    expect(view.kind).toBe(StageKind.Failed);
    expect(view.title).toBe("Chưa mở được video");
    expect(view.hint).toContain("Tải lại trang");
  });
});

describe("stageTag", () => {
  it("AC-19 nhãn 'Đoạn N · nhãn'; không có đoạn thì không nhãn", () => {
    expect(stageTag(segment(8))).toBe("Đoạn 9 · Tiệm sửa xe");
    expect(stageTag(undefined)).toBeNull();
  });
});

describe("markerPercent", () => {
  it("AC-35 vạch QC theo phần trăm thời lượng, kẹp 0–100, thời lượng 0 -> 0", () => {
    expect(markerPercent({ at: 50, duration: 200 })).toBe(25);
    expect(markerPercent({ at: 500, duration: 200 })).toBe(100);
    expect(markerPercent({ at: -5, duration: 200 })).toBe(0);
    expect(markerPercent({ at: 5, duration: 0 })).toBe(0);
  });
});

describe("playSegmentAvailability", () => {
  it("AC-19 chỉ phát đoạn khi có video và đoạn có mốc giờ, ngược lại kèm lý do", () => {
    expect(playSegmentAvailability({ hasVideo: true, hasTimecode: true })).toEqual({ isEnabled: true, reason: null });
    const blocked = playSegmentAvailability({ hasVideo: true, hasTimecode: false });

    expect(blocked.isEnabled).toBe(false);
    expect(blocked.reason).toBe("Phát được khi video đã dựng xong và đoạn có mốc giờ.");
    expect(playSegmentAvailability({ hasVideo: false, hasTimecode: true }).isEnabled).toBe(false);
  });
});

describe("cột trái", () => {
  it("AC-37 tiến độ ảnh cảnh đếm đoạn đã xong; không đoạn thì rỗng", () => {
    const segments = [segment(0), segment(1, { state: SegmentState.Run }), segment(2, { state: SegmentState.Wait })];

    expect(sceneProgressText(segments)).toBe("1/3");
    expect(sceneProgressText([])).toBe("");
  });

  it("đếm từ của kịch bản", () => {
    expect(countScriptWords([{ text: "Con đường về dài" }, { text: "  nhiều   năm sau " }])).toBe(7);
    expect(countScriptWords([])).toBe(0);
  });

  it("bản thu giọng: link khi có asset narration.m4a, không thì null", () => {
    expect(narrationUrlOf({ videoId: 12, assets: { "narration.m4a": 90 } })).toBe("/api/videos/12/narration.m4a?v=90");
    expect(narrationUrlOf({ videoId: 12, assets: {} })).toBeNull();
  });
});
