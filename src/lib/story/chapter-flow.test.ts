import { describe, expect, it } from "vitest";
import { chapterFlowSteps, type ChapterFlowFacts, type ChapterFlowVideo } from "./chapter-flow";
import { flowDetailText, formatFlowElapsed, formatFlowStamp } from "./chapter-flow-text";
import { ChapterFlowDetail } from "./enums/ChapterFlowDetail.enum";
import { ChapterFlowStatus } from "./enums/ChapterFlowStatus.enum";
import { ChapterFlowStepId } from "./enums/ChapterFlowStepId.enum";
import { ChapterFlowTargetKind } from "./enums/ChapterFlowTargetKind.enum";
import { ChapterPageState } from "./enums/ChapterPageState.enum";

const NOW = Date.parse("2026-12-22T10:00:00.000Z");
const CREATED = new Date("2026-12-18T07:02:00.000Z");
const MINUTE_MS = 60_000;

const facts = (overrides: Partial<ChapterFlowFacts> = {}): ChapterFlowFacts => ({
  state: ChapterPageState.PendingReview, isLife: true, hasContent: true, chapterCreatedAt: CREATED, chapterUpdatedAt: new Date("2026-12-21T02:30:00.000Z"),
  writtenAt: "2026-12-18T13:15:00.000Z", progress: null, activeAct: null, doctorScore: 74, video: null, now: NOW, ...overrides,
});

const video = (overrides: Partial<ChapterFlowVideo> = {}): ChapterFlowVideo => ({
  id: 812, status: "queued", uploadStatus: "none", editableHeld: false, steps: {}, qcDecision: null, qcScore: null, youtubeVideoId: null, ...overrides,
});

/** Dòng phụ đã đổi thành chữ: policy chỉ trả mã, chữ nằm ở chapter-flow-text. */
const flow = (input: ChapterFlowFacts) => chapterFlowSteps(input).map((step) => ({ ...step, detail: flowDetailText(step.detail) }));

const done = (finishedAt: string) => ({ state: "done" as const, finishedAt });
const summary = (list: ReturnType<typeof flow>) => list.map((step) => `${step.id}:${step.status}`);

describe("AC-1 chapterFlowSteps: 9 bước, nhãn và thứ tự", () => {
  it("đúng 9 bước theo thứ tự Dàn ý → Đăng YouTube", () => {
    const steps = flow(facts());
    expect(steps.map((step) => step.id)).toEqual(Object.values(ChapterFlowStepId));
    expect(steps.map((step) => step.label)).toEqual(["Dàn ý", "Viết (5 hồi)", "Doctor", "Duyệt", "Giọng đọc", "Ảnh cảnh", "Dựng phim", "QC", "Đăng YouTube"]);
  });

  it("truyện không phải chuyện đời không có '(5 hồi)'", () => {
    expect(flow(facts({ isLife: false }))[1].label).toBe("Viết");
  });
});

describe("trạng thái từng bước theo dữ liệu thật", () => {
  it("Dàn ý (chỉ có dàn ý): Dàn ý xong kèm giờ tạo theo giờ Việt Nam; Viết là bước hiện tại 'Chờ viết'; còn lại chưa tới", () => {
    const steps = flow(facts({ state: ChapterPageState.Outline, hasContent: false, writtenAt: null, doctorScore: null }));
    expect(steps[0]).toMatchObject({ status: ChapterFlowStatus.Done, detail: "18/12 14:02" });
    expect(steps[1]).toMatchObject({ status: ChapterFlowStatus.Current, detail: "Chờ viết" });
    expect(steps.slice(2).every((step) => step.status === ChapterFlowStatus.Upcoming && step.detail === "–")).toBe(true);
  });

  it("Đang viết: bước Viết là hiện tại kèm hồi đang viết và thời gian chạy", () => {
    const progress = { startedAt: new Date(NOW - 4 * MINUTE_MS).toISOString(), updatedAt: new Date(NOW - 5_000).toISOString() };
    const steps = flow(facts({ state: ChapterPageState.Writing, hasContent: false, writtenAt: null, doctorScore: null, progress, activeAct: 3 }));
    expect(steps[1]).toMatchObject({ status: ChapterFlowStatus.Current, detail: "Hồi 3/5 · 4 phút" });
    expect(steps[2].status).toBe(ChapterFlowStatus.Upcoming);
  });

  it("Viết lỗi: bước Viết là lỗi kèm hồi dừng và thời gian đã chạy; không bước nào là hiện tại", () => {
    const progress = { startedAt: "2026-12-22T09:00:00.000Z", updatedAt: "2026-12-22T09:02:40.000Z" };
    const steps = flow(facts({ state: ChapterPageState.Error, hasContent: true, writtenAt: null, doctorScore: null, progress, activeAct: 2 }));
    expect(steps[1]).toMatchObject({ status: ChapterFlowStatus.Failed, detail: "Lỗi ở hồi 2 · 2 phút 40" });
    expect(steps.some((step) => step.status === ChapterFlowStatus.Current)).toBe(false);
  });

  it("Chờ duyệt, Doctor 74: Doctor xong nhưng cần xem, Duyệt là bước hiện tại", () => {
    const steps = flow(facts());
    expect(steps[2]).toMatchObject({ status: ChapterFlowStatus.Review, detail: "74 · cần xem" });
    expect(steps[3]).toMatchObject({ status: ChapterFlowStatus.Current, detail: "Chờ bạn duyệt" });
    expect(summary(steps).slice(4)).toEqual(["voice:upcoming", "images:upcoming", "render:upcoming", "qc:upcoming", "publish:upcoming"]);
  });

  it("nhãn Doctor theo ngưỡng 80 và 70", () => {
    const detailOf = (doctorScore: number) => flow(facts({ doctorScore }))[2];
    expect(detailOf(80)).toMatchObject({ status: ChapterFlowStatus.Done, detail: "80 · Đạt" });
    expect(detailOf(70)).toMatchObject({ status: ChapterFlowStatus.Review, detail: "70 · cần xem" });
    expect(detailOf(69)).toMatchObject({ status: ChapterFlowStatus.Review, detail: "69 · chưa đạt" });
  });

  it("chưa có điểm Doctor: bước Doctor chưa tới và không chặn bước hiện tại là Duyệt", () => {
    const steps = flow(facts({ doctorScore: null }));
    expect(steps[2]).toMatchObject({ status: ChapterFlowStatus.Upcoming, detail: "–" });
    expect(steps[3].status).toBe(ChapterFlowStatus.Current);
  });

  it("đã duyệt, video đang dựng: Giọng, Ảnh xong, Dựng phim là hiện tại", () => {
    const steps = flow(facts({
      state: ChapterPageState.Approved, doctorScore: 86,
      video: video({ steps: { tts: done("2026-12-21T02:52:00.000Z"), images: done("2026-12-21T03:40:00.000Z"), video: { state: "run" } } }),
    }));
    expect(summary(steps)).toEqual(["outline:done", "write:done", "doctor:done", "approve:done", "voice:done", "images:done", "render:current", "qc:upcoming", "publish:upcoming"]);
    expect(steps[4].detail).toBe("21/12 09:52");
    expect(steps[6].detail).toBe("Đang dựng");
  });

  it("Held (video giữ trước khi xuất): Dựng phim là lỗi 'Giữ lại, chờ sửa', Doctor 68 chưa đạt", () => {
    const steps = flow(facts({
      state: ChapterPageState.Held, doctorScore: 68,
      video: video({ status: "held", editableHeld: true, steps: { tts: done("2026-12-21T02:52:00.000Z"), images: done("2026-12-21T03:40:00.000Z") } }),
    }));
    expect(steps[2]).toMatchObject({ status: ChapterFlowStatus.Review, detail: "68 · chưa đạt" });
    expect(steps[6]).toMatchObject({ status: ChapterFlowStatus.Failed, detail: "Giữ lại, chờ sửa" });
    expect(steps.some((step) => step.status === ChapterFlowStatus.Current)).toBe(false);
  });

  it("video lỗi ở bước giọng đọc → bước Giọng đọc là lỗi", () => {
    const steps = flow(facts({ state: ChapterPageState.Approved, video: video({ status: "failed", steps: { tts: { state: "error" } } }) }));
    expect(steps[4].status).toBe(ChapterFlowStatus.Failed);
  });

  it("QC chờ duyệt video: bước QC là hiện tại; QC giữ lại: bước QC là lỗi", () => {
    const rendered = { tts: done("2026-12-21T02:52:00.000Z"), images: done("2026-12-21T03:40:00.000Z"), video: done("2026-12-21T05:00:00.000Z") };
    const waiting = flow(facts({ state: ChapterPageState.Approved, video: video({ status: "awaiting_approval", steps: rendered }) }));
    expect(waiting[7]).toMatchObject({ status: ChapterFlowStatus.Current, detail: "Chờ duyệt video" });
    const held = flow(facts({ state: ChapterPageState.Approved, video: video({ status: "held", steps: rendered }) }));
    expect(held[7]).toMatchObject({ status: ChapterFlowStatus.Failed, detail: "Giữ lại" });
  });

  it("đã đăng: mọi bước xong kể cả bước không có nhật ký; Đăng YouTube mở Studio", () => {
    const steps = flow(facts({
      state: ChapterPageState.Approved, doctorScore: 90, video: video({ status: "published", uploadStatus: "scheduled", qcDecision: "publish", qcScore: 96, youtubeVideoId: "abc123" }),
    }));
    expect(steps.every((step) => step.status === ChapterFlowStatus.Done)).toBe(true);
    expect(steps[8].target).toEqual({ kind: ChapterFlowTargetKind.External, href: "https://studio.youtube.com/video/abc123/edit" });
  });
});

describe("đích bấm của từng bước", () => {
  it("bốn bước đầu mở chế độ/tab trong trang, không dùng liên kết", () => {
    const targets = flow(facts()).slice(0, 4).map((step) => step.target);
    expect(targets).toEqual([
      { kind: ChapterFlowTargetKind.Cards, href: null }, { kind: ChapterFlowTargetKind.WriteTab, href: null },
      { kind: ChapterFlowTargetKind.DoctorTab, href: null }, { kind: ChapterFlowTargetKind.ReadView, href: null },
    ]);
  });

  it("Giọng đến QC mở /videos/{id}#bước khi đã tới; chưa có video hoặc chưa tới thì tắt", () => {
    const rendered = { tts: done("2026-12-21T02:52:00.000Z"), images: done("2026-12-21T03:40:00.000Z"), video: { state: "run" as const } };
    const steps = flow(facts({ state: ChapterPageState.Approved, video: video({ steps: rendered }) }));
    expect(steps[4].target).toEqual({ kind: ChapterFlowTargetKind.Video, href: "/videos/812#voice" });
    expect(steps[5].target.href).toBe("/videos/812#images");
    expect(steps[6].target.href).toBe("/videos/812#render");
    expect(steps[7].target).toEqual({ kind: ChapterFlowTargetKind.None, href: null });
    expect(steps[8].target).toEqual({ kind: ChapterFlowTargetKind.None, href: null });
    const noVideo = flow(facts());
    expect(noVideo.slice(4).every((step) => step.target.kind === ChapterFlowTargetKind.None)).toBe(true);
  });
});

describe("định dạng giờ và thời gian chạy", () => {
  it("formatFlowStamp theo giờ Việt Nam, ngày/tháng giờ:phút", () => {
    expect(formatFlowStamp(new Date("2026-12-18T07:02:00.000Z"))).toBe("18/12 14:02");
    expect(formatFlowStamp(new Date("2026-12-31T18:05:00.000Z"))).toBe("01/01 01:05");
  });

  it("formatFlowElapsed: giây, phút tròn, phút kèm giây; âm thì 0 giây", () => {
    expect(formatFlowElapsed(45_000)).toBe("45 giây");
    expect(formatFlowElapsed(4 * MINUTE_MS)).toBe("4 phút");
    expect(formatFlowElapsed(160_000)).toBe("2 phút 40");
    expect(formatFlowElapsed(-5)).toBe("0 giây");
  });
});

describe("RV-CLEAN R6: policy trả mã, không dựng chữ", () => {
  it("dòng phụ của từng bước là mã enum kèm giá trị thô", () => {
    const steps = chapterFlowSteps(facts());
    expect(steps[0].detail).toEqual({ code: ChapterFlowDetail.Stamp, at: CREATED.toISOString() });
    expect(steps[2].detail).toEqual({ code: ChapterFlowDetail.DoctorLook, score: 74 });
    expect(steps[3].detail.code).toBe(ChapterFlowDetail.WaitApprove);
    expect(steps[4].detail.code).toBe(ChapterFlowDetail.Pending);
  });

  it("đang viết: mã Writing kèm hồi và thời gian chạy (mili giây)", () => {
    const progress = { startedAt: new Date(NOW - 4 * MINUTE_MS).toISOString(), updatedAt: new Date(NOW - 5_000).toISOString() };
    const steps = chapterFlowSteps(facts({ state: ChapterPageState.Writing, hasContent: false, writtenAt: null, doctorScore: null, progress, activeAct: 3 }));
    expect(steps[1].detail).toEqual({ code: ChapterFlowDetail.Writing, act: 3, elapsedMs: 4 * MINUTE_MS });
  });
});
