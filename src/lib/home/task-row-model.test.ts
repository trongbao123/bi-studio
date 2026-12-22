import { describe, expect, it } from "vitest";
import { StageState } from "@/lib/story-flow/enums/StageState.enum";
import { StoryStage } from "@/lib/story-flow/enums/StoryStage.enum";
import { Urgency } from "@/lib/story-flow/enums/Urgency.enum";
import { ScoreKind } from "./enums/ScoreKind.enum";
import { StateTone } from "./enums/StateTone.enum";
import { HOUR_MS, NOW, rowOf } from "./__tests__/fixtures";
import { buildTaskRow } from "./task-row-model";

const NO_SCORES = { doctor: null, outline: null, qc: null };

describe("buildTaskRow", () => {
  it("AC-7: tiêu đề 'Ch.N: tên', tên kênh, nhãn bước, lý do và đúng một nút", () => {
    const model = buildTaskRow(rowOf({}, { chapterNo: 38, title: "Xếp vali" }), NO_SCORES, NOW);

    expect(model).toMatchObject({ key: "task-1", title: "Ch.38: Xếp vali", channelName: "Chuyện Đời Lắng Đọng", stageLabel: "Duyệt video" });
    expect(model.action).toEqual({ label: "Xem và duyệt", href: "/videos/7" });
  });

  it("AC-7: dòng máy làm không có nút; việc gấp có cờ gấp", () => {
    const machine = buildTaskRow(rowOf({ urgency: Urgency.Machine, action: null }), NO_SCORES, NOW);
    const urgent = buildTaskRow(rowOf({ urgency: Urgency.Urgent }), NO_SCORES, NOW);

    expect(machine.action).toBeNull();
    expect(urgent.isUrgent).toBe(true);
    expect(machine.isUrgent).toBe(false);
  });

  it("AC-7/AC-8: video chờ duyệt hiện điểm QC; truyện chờ duyệt hiện điểm Doctor; dàn ý hiện điểm dàn ý", () => {
    const scores = { doctor: 83, outline: 71, qc: 91 };

    const video = buildTaskRow(rowOf({ stage: StoryStage.ReviewVideo }), scores, NOW);
    const story = buildTaskRow(rowOf({ stage: StoryStage.ReviewStory }), scores, NOW);
    const outline = buildTaskRow(rowOf({ stage: StoryStage.Outline }), scores, NOW);

    expect(video.score).toMatchObject({ label: "QC", value: 91 });
    expect(story.score).toMatchObject({ label: "Doctor", value: 83 });
    expect(outline.score).toMatchObject({ value: 71 });
  });

  it("AC-8: video chưa có điểm QC thì rơi về điểm Doctor; không có điểm nào thì null", () => {
    const fallback = buildTaskRow(rowOf({ stage: StoryStage.ReviewVideo }), { doctor: 66, outline: null, qc: null }, NOW);
    const none = buildTaskRow(rowOf({ stage: StoryStage.Render }), NO_SCORES, NOW);

    expect(fallback.score).toMatchObject({ label: "Doctor", value: 66 });
    expect(none.score).toBeNull();
    expect(ScoreKind.Doctor).toBe("doctor");
  });

  it("AC-7: chip màu theo trạng thái bước", () => {
    const blocked = buildTaskRow(rowOf({ state: StageState.Blocked, stateLabel: "Bị dừng" }), NO_SCORES, NOW);
    const waiting = buildTaskRow(rowOf({ state: StageState.Waiting }), NO_SCORES, NOW);
    const running = buildTaskRow(rowOf({ state: StageState.Running, stateLabel: "Đang dựng" }), NO_SCORES, NOW);

    expect([blocked.chipTone, waiting.chipTone, running.chipTone]).toEqual([StateTone.Bad, StateTone.Warn, StateTone.Run]);
    expect(blocked.chipLabel).toBe("Bị dừng");
  });

  it("AC-7: tuổi, cờ mới và hạn 'Quá hẹn' lấy từ dòng", () => {
    const late = new Date(NOW.getTime() - HOUR_MS);

    const model = buildTaskRow(rowOf({ isOverdue: true, publishAt: late }, { updatedAt: new Date(NOW.getTime() - 3 * HOUR_MS) }), NO_SCORES, NOW);

    expect(model.age).toMatchObject({ text: "3 giờ", isNew: true });
    expect(model.deadline).toEqual({ text: "Quá hẹn 19:00", isOverdue: true });
  });

  it("AC-7: ô chữ thumbnail lấy vài từ đầu của tên chương viết hoa; có ảnh bìa thì kèm bìa", () => {
    const noCover = buildTaskRow(rowOf({}, { title: "Xếp vali của ông ra cổng nhà" }), NO_SCORES, NOW);
    const withCover = buildTaskRow(rowOf({}, { cover: { file: "thumbnail.jpg", version: 3 }, videoId: 9 }), NO_SCORES, NOW);

    expect(noCover.thumbText).toBe("XẾP VALI CỦA");
    expect(noCover.coverUrl).toBeNull();
    expect(withCover.coverUrl).toContain("thumbnail.jpg");
  });

  it("AC-6 [YC-1]: video đã lên YouTube mà chưa có ảnh bìa asset thì dòng việc dùng ảnh YouTube", () => {
    const model = buildTaskRow(rowOf({}, { youtubeVideoId: "yt9", videoId: 9, cover: null }), NO_SCORES, NOW);

    expect(model.coverUrl).toBe("https://i.ytimg.com/vi/yt9/mqdefault.jpg");
  });

  it("AC-7: dải quy trình đủ tám bước", () => {
    expect(buildTaskRow(rowOf(), NO_SCORES, NOW).steps).toHaveLength(8);
  });
});

describe("buildTaskRow: thanh bước và hạn (UI-POLISH)", () => {
  it("AC-2: bước hiện tại là 7/8 'Dựng' khi chương ở bước dựng", () => {
    const model = buildTaskRow(rowOf({ stage: StoryStage.Render, state: StageState.Blocked }), NO_SCORES, NOW);

    expect(model.stepProgress).toEqual({ position: 7, total: 8, name: "Dựng" });
  });

  it("AC-2: chờ vẽ ảnh trên web thì đứng ở bước 6/8 'Ảnh'", () => {
    const model = buildTaskRow(rowOf({ stage: StoryStage.Render, state: StageState.Waiting, waitingForWebArt: true }), NO_SCORES, NOW);

    expect(model.stepProgress).toEqual({ position: 6, total: 8, name: "Ảnh" });
  });

  it("AC-2: chương đã đăng xong thì dừng ở bước cuối 8/8", () => {
    const model = buildTaskRow(rowOf({ stage: StoryStage.Publish, state: StageState.Done }), NO_SCORES, NOW);

    expect(model.stepProgress).toEqual({ position: 8, total: 8, name: "Đăng" });
  });

  it("AC-3: quá hẹn từ một ngày trở lên ghi 'Quá hẹn N ngày'", () => {
    const publishAt = new Date(NOW.getTime() - 5 * 24 * HOUR_MS - HOUR_MS);

    const model = buildTaskRow(rowOf({ isOverdue: true, publishAt }), NO_SCORES, NOW);

    expect(model.deadline).toEqual({ text: "Quá hẹn 5 ngày", isOverdue: true });
  });
});
