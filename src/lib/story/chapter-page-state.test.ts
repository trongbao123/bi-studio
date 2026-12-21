import { describe, expect, it } from "vitest";
import { WRITE_PROGRESS_STALE_MS } from "./constants/write-progress.constant";
import { ChapterPageState } from "./enums/ChapterPageState.enum";
import { ChapterPrimaryKind } from "./enums/ChapterPrimaryKind.enum";
import { ChapterSideTab } from "./enums/ChapterSideTab.enum";
import { ChapterStageView } from "./enums/ChapterStageView.enum";
import { WriteProgressStatus } from "./enums/WriteProgressStatus.enum";
import {
  canEditChapter,
  chapterMenuItems,
  chapterPageState,
  chapterPrimaryAction,
  defaultSideTab,
  defaultStageView,
  sideTabOf,
  stageViewOf,
  writeJustSettled,
  visibleWriteProgress,
  chapterProgressNote,
  canUseWebWrite,
  type ChapterProgressSnapshot,
} from "./chapter-page-state";
import { ChapterProgressNoteKind } from "./enums/ChapterProgressNoteKind.enum";
import { ChapterMenuItem } from "./enums/ChapterMenuItem.enum";

const NOW = Date.parse("2026-12-22T10:00:00.000Z");
const SAVED_AT = new Date("2026-12-22T09:00:00.000Z");
const iso = (offsetMs: number) => new Date(NOW + offsetMs).toISOString();

const progress = (status: WriteProgressStatus, updatedAt: string, part: [number, number] | null = null): ChapterProgressSnapshot => ({
  status, updatedAt, partIndex: part?.[0] ?? null, partTotal: part?.[1] ?? null,
});

const stateOf = (overrides: Partial<Parameters<typeof chapterPageState>[0]> = {}) =>
  chapterPageState({ status: "draft", chapterUpdatedAt: SAVED_AT, progress: null, heldEditable: false, now: NOW, ...overrides });

describe("AC-1 chapterPageState: bảng quyết định 6 trạng thái", () => {
  it("không tiến độ: theo status chương", () => {
    expect(stateOf({ status: "outline" })).toBe(ChapterPageState.Outline);
    expect(stateOf({ status: "draft" })).toBe(ChapterPageState.PendingReview);
    expect(stateOf({ status: "approved" })).toBe(ChapterPageState.Approved);
  });

  it("approved + sửa được bản held → Held", () => {
    expect(stateOf({ status: "approved", heldEditable: true })).toBe(ChapterPageState.Held);
  });

  it("progress Running còn mới → Writing, thắng mọi trạng thái khác", () => {
    const running = progress(WriteProgressStatus.Running, iso(-60_000));
    expect(stateOf({ status: "outline", progress: running })).toBe(ChapterPageState.Writing);
    expect(stateOf({ status: "approved", heldEditable: true, progress: running })).toBe(ChapterPageState.Writing);
  });

  it("Running đúng biên WRITE_PROGRESS_STALE_MS vẫn là Writing, quá một mili giây → Error", () => {
    const edge = progress(WriteProgressStatus.Running, iso(-WRITE_PROGRESS_STALE_MS));
    const past = progress(WriteProgressStatus.Running, iso(-WRITE_PROGRESS_STALE_MS - 1));
    expect(stateOf({ progress: edge, chapterUpdatedAt: new Date(NOW - WRITE_PROGRESS_STALE_MS - 10_000) })).toBe(ChapterPageState.Writing);
    expect(stateOf({ progress: past, chapterUpdatedAt: new Date(NOW - WRITE_PROGRESS_STALE_MS - 10_000) })).toBe(ChapterPageState.Error);
  });

  it("progress Failed mới hơn lần lưu → Error", () => {
    expect(stateOf({ progress: progress(WriteProgressStatus.Failed, iso(-1_000)) })).toBe(ChapterPageState.Error);
  });

  it("Failed cũ hơn lần lưu chương → bỏ qua, theo status", () => {
    const old = progress(WriteProgressStatus.Failed, new Date(SAVED_AT.getTime() - 1).toISOString());
    expect(stateOf({ status: "draft", progress: old })).toBe(ChapterPageState.PendingReview);
  });

  it("Running quá hạn nhưng cũ hơn lần lưu → bỏ qua", () => {
    const old = progress(WriteProgressStatus.Running, new Date(SAVED_AT.getTime() - 1).toISOString());
    expect(stateOf({ status: "outline", progress: old })).toBe(ChapterPageState.Outline);
  });

  it("Failed bằng đúng lần lưu vẫn tính (≥)", () => {
    expect(stateOf({ progress: progress(WriteProgressStatus.Failed, SAVED_AT.toISOString()) })).toBe(ChapterPageState.Error);
  });

  it("Error thắng Held; progress Done không ảnh hưởng", () => {
    const failed = progress(WriteProgressStatus.Failed, iso(-1_000));
    expect(stateOf({ status: "approved", heldEditable: true, progress: failed })).toBe(ChapterPageState.Error);
    expect(stateOf({ status: "outline", progress: progress(WriteProgressStatus.Done, iso(-1_000)) })).toBe(ChapterPageState.Outline);
  });

  it("updatedAt không đọc được → coi như không có tiến độ", () => {
    expect(stateOf({ status: "draft", progress: progress(WriteProgressStatus.Running, "không phải ngày") })).toBe(ChapterPageState.PendingReview);
  });
});

describe("AC-1 chapterPrimaryAction: đúng một nút chính theo bảng", () => {
  const base = { hasContent: true, blockedReason: null, videoId: null, progress: null };

  it("Writing: disabled, nhãn kèm phần x/y; ngoài bước Writer chỉ 'Đang viết…'", () => {
    const withPart = chapterPrimaryAction({ ...base, state: ChapterPageState.Writing, progress: progress(WriteProgressStatus.Running, iso(0), [2, 5]) });
    expect(withPart).toMatchObject({ kind: ChapterPrimaryKind.Busy, label: "Đang viết, phần 2/5", disabled: true });
    const noPart = chapterPrimaryAction({ ...base, state: ChapterPageState.Writing, progress: progress(WriteProgressStatus.Running, iso(0)) });
    expect(noPart).toMatchObject({ kind: ChapterPrimaryKind.Busy, label: "Đang viết…", disabled: true });
  });

  it("Error → Viết lại; Outline → Viết chương; Held → Lưu và dựng lại", () => {
    expect(chapterPrimaryAction({ ...base, state: ChapterPageState.Error })).toMatchObject({ kind: ChapterPrimaryKind.Write, label: "Viết lại", disabled: false });
    expect(chapterPrimaryAction({ ...base, state: ChapterPageState.Outline })).toMatchObject({ kind: ChapterPrimaryKind.Write, label: "Viết chương", disabled: false });
    expect(chapterPrimaryAction({ ...base, state: ChapterPageState.Held })).toMatchObject({ kind: ChapterPrimaryKind.SaveHeld, label: "Lưu và dựng lại", disabled: false });
  });

  it("PendingReview: Duyệt chương; lỗi sự thật → disabled kèm lý do; không chữ → disabled", () => {
    expect(chapterPrimaryAction({ ...base, state: ChapterPageState.PendingReview })).toMatchObject({ kind: ChapterPrimaryKind.Approve, label: "Duyệt chương", disabled: false, reason: null });
    const blocked = chapterPrimaryAction({ ...base, state: ChapterPageState.PendingReview, blockedReason: "Kịch bản còn lỗi sự thật" });
    expect(blocked).toMatchObject({ kind: ChapterPrimaryKind.Approve, disabled: true, reason: "Kịch bản còn lỗi sự thật" });
    const empty = chapterPrimaryAction({ ...base, state: ChapterPageState.PendingReview, hasContent: false });
    expect(empty.disabled).toBe(true);
    expect(empty.reason).toBeTruthy();
  });

  it("Approved: có video → Xem video + href; không video → không nút chính", () => {
    expect(chapterPrimaryAction({ ...base, state: ChapterPageState.Approved, videoId: 9 })).toMatchObject({ kind: ChapterPrimaryKind.ViewVideo, label: "Xem video", href: "/videos/9", disabled: false });
    expect(chapterPrimaryAction({ ...base, state: ChapterPageState.Approved }).kind).toBe(ChapterPrimaryKind.None);
  });

  it("mọi trạng thái có đúng một kết quả, không trạng thái nào trả hai nút", () => {
    for (const state of Object.values(ChapterPageState)) {
      const primary = chapterPrimaryAction({ ...base, state, videoId: 3, progress: progress(WriteProgressStatus.Running, iso(0), [1, 2]) });
      expect(Object.values(ChapterPrimaryKind)).toContain(primary.kind);
    }
  });
});

describe("AC-2 chapterMenuItems và AC-5 canEditChapter", () => {
  it("Approved có video: Bỏ duyệt, Bảng chương; Xem tiến trình video khi nút chính không phải Xem video", () => {
    expect(chapterMenuItems({ state: ChapterPageState.Approved, primaryKind: ChapterPrimaryKind.ViewVideo, videoId: 9 }))
      .toEqual([ChapterMenuItem.Unapprove, ChapterMenuItem.SeriesBoard]);
    expect(chapterMenuItems({ state: ChapterPageState.Held, primaryKind: ChapterPrimaryKind.SaveHeld, videoId: 9 }))
      .toEqual([ChapterMenuItem.SeriesBoard, ChapterMenuItem.VideoProgress]);
  });

  it("Approved không video: chỉ Bỏ duyệt và Bảng chương", () => {
    expect(chapterMenuItems({ state: ChapterPageState.Approved, primaryKind: ChapterPrimaryKind.None, videoId: null }))
      .toEqual([ChapterMenuItem.Unapprove, ChapterMenuItem.SeriesBoard]);
  });

  it("chương sửa được: có Sửa chữ", () => {
    expect(chapterMenuItems({ state: ChapterPageState.PendingReview, primaryKind: ChapterPrimaryKind.Approve, videoId: null }))
      .toEqual([ChapterMenuItem.EditText, ChapterMenuItem.SeriesBoard]);
  });

  it("canEditChapter: tắt khi Approved, Held, Writing", () => {
    expect(canEditChapter(ChapterPageState.Writing)).toBe(false);
    expect(canEditChapter(ChapterPageState.Held)).toBe(false);
    expect(canEditChapter(ChapterPageState.Approved)).toBe(false);
    expect(canEditChapter(ChapterPageState.PendingReview)).toBe(true);
    expect(canEditChapter(ChapterPageState.Outline)).toBe(true);
    expect(canEditChapter(ChapterPageState.Error)).toBe(true);
  });
});

describe("AC-5/AC-7 mặc định chế độ giữa và tab phải, ?view ?tab ngoài danh sách → mặc định", () => {
  it("dàn ý → Thẻ + tab Công cụ; còn lại → Đọc + tab Góp ý", () => {
    expect(defaultStageView("outline")).toBe(ChapterStageView.Cards);
    expect(defaultStageView("draft")).toBe(ChapterStageView.Read);
    expect(defaultStageView("approved")).toBe(ChapterStageView.Read);
    expect(defaultSideTab("outline")).toBe(ChapterSideTab.Tools);
    expect(defaultSideTab("draft")).toBe(ChapterSideTab.Feedback);
    expect(defaultSideTab("approved")).toBe(ChapterSideTab.Feedback);
  });

  it("giá trị hợp lệ ghi đè mặc định", () => {
    expect(stageViewOf("outline", "draft")).toBe(ChapterStageView.Outline);
    expect(stageViewOf("cards", "approved")).toBe(ChapterStageView.Cards);
    expect(sideTabOf("cast", "draft")).toBe(ChapterSideTab.Cast);
    expect(sideTabOf("tools", "approved")).toBe(ChapterSideTab.Tools);
  });

  it("sai, rỗng, mảng, undefined → mặc định", () => {
    expect(stageViewOf("<script>", "draft")).toBe(ChapterStageView.Read);
    expect(stageViewOf(["read", "cards"], "outline")).toBe(ChapterStageView.Cards);
    expect(stageViewOf(undefined, "outline")).toBe(ChapterStageView.Cards);
    expect(sideTabOf("", "outline")).toBe(ChapterSideTab.Tools);
    expect(sideTabOf("constructor", "draft")).toBe(ChapterSideTab.Feedback);
    expect(sideTabOf(undefined, "draft")).toBe(ChapterSideTab.Feedback);
  });
});

describe("AC-13 writeJustSettled: tự làm mới trang khi lượt viết vừa xong", () => {
  const item = (status: WriteProgressStatus) => ({ status });

  it("đang chạy rồi không còn chạy (xong, lỗi hoặc biến mất) → làm mới", () => {
    expect(writeJustSettled(true, [item(WriteProgressStatus.Done)])).toBe(true);
    expect(writeJustSettled(true, [item(WriteProgressStatus.Failed)])).toBe(true);
    expect(writeJustSettled(true, [])).toBe(true);
  });

  it("vẫn đang chạy, hoặc trước đó cũng không chạy → không làm mới", () => {
    expect(writeJustSettled(true, [item(WriteProgressStatus.Running)])).toBe(false);
    expect(writeJustSettled(false, [item(WriteProgressStatus.Done)])).toBe(false);
    expect(writeJustSettled(false, [])).toBe(false);
  });
});

describe("AC-14 visibleWriteProgress: chỉ hiện thẻ của lượt đang chạy và còn cập nhật", () => {
  const view = (status: WriteProgressStatus, updatedAt: string) => ({ status, updatedAt });
  const fresh = view(WriteProgressStatus.Running, iso(-1_000));
  const stale = view(WriteProgressStatus.Running, iso(-WRITE_PROGRESS_STALE_MS - 1));
  const done = view(WriteProgressStatus.Done, iso(-1_000));
  const failed = view(WriteProgressStatus.Failed, iso(-1_000));

  it("runningOnly: giữ lượt Running còn mới, bỏ Done, Failed và Running quá hạn", () => {
    expect(visibleWriteProgress([fresh, stale, done, failed], NOW, true)).toEqual([fresh]);
  });

  it("Running đúng biên WRITE_PROGRESS_STALE_MS còn hiện", () => {
    const edge = view(WriteProgressStatus.Running, iso(-WRITE_PROGRESS_STALE_MS));
    expect(visibleWriteProgress([edge], NOW, true)).toEqual([edge]);
  });

  it("không runningOnly: giữ nguyên mọi lượt; danh sách rỗng → rỗng", () => {
    expect(visibleWriteProgress([fresh, stale, done, failed], NOW, false)).toHaveLength(4);
    expect(visibleWriteProgress([], NOW, true)).toEqual([]);
  });

  it("updatedAt không đọc được coi như quá hạn khi runningOnly", () => {
    expect(visibleWriteProgress([view(WriteProgressStatus.Running, "không phải ngày")], NOW, true)).toEqual([]);
  });
});

describe("AC-14 chapterProgressNote: lý do của lượt viết gần nhất", () => {
  const snapshot = (status: WriteProgressStatus, updatedAt: string, reason: string | null) => ({ status, updatedAt, partIndex: null, partTotal: null, reason });

  it("Error: lý do của lượt lỗi, thiếu lý do thì có câu mặc định", () => {
    const failed = snapshot(WriteProgressStatus.Failed, iso(-1_000), "Gemini trả về rỗng");
    expect(chapterProgressNote({ state: ChapterPageState.Error, progress: failed, chapterUpdatedAt: SAVED_AT })).toEqual({ kind: ChapterProgressNoteKind.Failed, reason: "Gemini trả về rỗng" });
    const bare = snapshot(WriteProgressStatus.Failed, iso(-1_000), null);
    const note = chapterProgressNote({ state: ChapterPageState.Error, progress: bare, chapterUpdatedAt: SAVED_AT });
    expect(note?.kind).toBe(ChapterProgressNoteKind.Failed);
    expect(note?.reason).toBeTruthy();
  });

  it("lượt viết xong có lý do (dưới ngưỡng, trượt cổng mở đầu) và mới hơn lần lưu → hiện ghi chú Finished", () => {
    const done = snapshot(WriteProgressStatus.Done, iso(-1_000), "dưới ngưỡng — chờ chủ kênh duyệt: mở đầu lặp");
    expect(chapterProgressNote({ state: ChapterPageState.PendingReview, progress: done, chapterUpdatedAt: SAVED_AT }))
      .toEqual({ kind: ChapterProgressNoteKind.Finished, reason: "dưới ngưỡng — chờ chủ kênh duyệt: mở đầu lặp" });
  });

  it("không hiện: xong không lý do, lượt cũ hơn lần lưu, đang chạy, hoặc Failed khi trạng thái không phải Error", () => {
    const olderThanSave = snapshot(WriteProgressStatus.Done, new Date(SAVED_AT.getTime() - 1).toISOString(), "lý do cũ");
    expect(chapterProgressNote({ state: ChapterPageState.PendingReview, progress: olderThanSave, chapterUpdatedAt: SAVED_AT })).toBeNull();
    expect(chapterProgressNote({ state: ChapterPageState.PendingReview, progress: snapshot(WriteProgressStatus.Done, iso(-1_000), null), chapterUpdatedAt: SAVED_AT })).toBeNull();
    expect(chapterProgressNote({ state: ChapterPageState.Writing, progress: snapshot(WriteProgressStatus.Running, iso(-1_000), "x"), chapterUpdatedAt: SAVED_AT })).toBeNull();
    expect(chapterProgressNote({ state: ChapterPageState.PendingReview, progress: snapshot(WriteProgressStatus.Failed, iso(-1_000), "x"), chapterUpdatedAt: SAVED_AT })).toBeNull();
    expect(chapterProgressNote({ state: ChapterPageState.Outline, progress: null, chapterUpdatedAt: SAVED_AT })).toBeNull();
  });
});

describe("canUseWebWrite: tắt khung viết bằng web khi AI đang viết", () => {
  it("chỉ bật ở các trạng thái chưa duyệt và không đang viết", () => {
    expect(canUseWebWrite(ChapterPageState.Writing)).toBe(false);
    expect(canUseWebWrite(ChapterPageState.Approved)).toBe(false);
    expect(canUseWebWrite(ChapterPageState.Held)).toBe(false);
    expect(canUseWebWrite(ChapterPageState.Outline)).toBe(true);
    expect(canUseWebWrite(ChapterPageState.PendingReview)).toBe(true);
    expect(canUseWebWrite(ChapterPageState.Error)).toBe(true);
  });
});
