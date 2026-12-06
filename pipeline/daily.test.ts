import { describe, expect, it } from "vitest";
import { HISTORY_GENRE } from "@/lib/story/history";
import { hasUnresolvedOpeningGate } from "@/lib/story/service";
import { isRenderStuck, renderQueueOrder, shouldDispatchHistoryAuto, writeOutcomeNote, type RenderQueueRow } from "./daily";

const row = (o: Partial<RenderQueueRow>): RenderQueueRow => ({ id: 1, channel: "main", genre: "Tiên hiệp", ...o });

describe("lọc video lịch sử khỏi hàng đợi render chung (historyauto lo trọn)", () => {
  it("video lịch sử không vào hàng đợi chung, dù ngày nào", () => {
    const rows = [row({ id: 1, genre: HISTORY_GENRE, channel: "lich-su" }), row({ id: 2, genre: "Tiên hiệp" })];
    expect(renderQueueOrder(rows, "lich-su").map((r) => r.id)).toEqual([2]);
    expect(renderQueueOrder(rows, "chuyen-doi").map((r) => r.id)).toEqual([2]);
  });

  it("kênh phụ (không phải main) render trước kênh gốc", () => {
    const rows = [row({ id: 1, channel: "main" }), row({ id: 2, channel: "chuyen-doi" })];
    expect(renderQueueOrder(rows, "chuyen-doi").map((r) => r.id)).toEqual([2, 1]);
  });

  it("ngày kênh lịch sử: video chuyện đời tạm không vào hàng đợi, nhường lượt vẽ cho lịch sử", () => {
    const rows = [row({ id: 1, channel: "chuyen-doi" }), row({ id: 2, channel: "main" })];
    expect(renderQueueOrder(rows, "lich-su").map((r) => r.id)).toEqual([2]);
  });

  it("cùng kênh thì theo thứ tự id tăng dần", () => {
    const rows = [row({ id: 5 }), row({ id: 2 }), row({ id: 3 })];
    expect(renderQueueOrder(rows, "chuyen-doi").map((r) => r.id)).toEqual([2, 3, 5]);
  });
});

describe("video kẹt 'đang render' quá lâu (job bị huỷ/hết giờ giữa chừng)", () => {
  const now = new Date("2026-11-28T12:00:00Z");

  it("video thường kẹt quá 30 phút → requeue", () => {
    expect(isRenderStuck(false, new Date("2026-11-28T11:29:00Z"), now)).toBe(true);
    expect(isRenderStuck(false, new Date("2026-11-28T11:31:00Z"), now)).toBe(false);
  });

  it("video lịch sử chưa quá 7 giờ dù hơn 30 phút → KHÔNG requeue (dựng tới 4,5 giờ)", () => {
    expect(isRenderStuck(true, new Date("2026-11-28T08:00:00Z"), now)).toBe(false);
  });

  it("video lịch sử quá 7 giờ → requeue", () => {
    expect(isRenderStuck(true, new Date("2026-11-28T04:59:00Z"), now)).toBe(true);
  });
});

describe("daily có nên dispatch job lịch sử kế tiếp không — đếm bằng countHistoryBacklog, không phải status 'ready'", () => {
  it("kho chưa đủ → dispatch", () => {
    expect(shouldDispatchHistoryAuto(0, 2)).toBe(true);
    expect(shouldDispatchHistoryAuto(1, 2)).toBe(true);
  });

  it("kho đã đủ → không dispatch thêm", () => {
    expect(shouldDispatchHistoryAuto(2, 2)).toBe(false);
    expect(shouldDispatchHistoryAuto(3, 2)).toBe(false);
  });
});

it("dispatches existing queued work even when the history buffer is full", () => {
  expect(shouldDispatchHistoryAuto(2, 2, true)).toBe(true);
});

describe("writeOutcomeNote (LIFE-OPENING-GATE AC-1) — dòng kế tiếp trong tin Telegram báo chương vừa viết", () => {
  it("blocked → luôn báo GIỮ LẠI chờ duyệt tay, dù series bật autoApprove", () => {
    const note = writeOutcomeNote({ chapter: { id: 42, blocked: true, warning: "Mở đầu chưa đạt: ..." }, autoApprove: true });
    expect(note).toMatch(/GIỮ LẠI/);
    expect(note).toContain("/chapters/42");
    expect(note).toContain("Mở đầu chưa đạt");
  });

  it("không blocked + autoApprove → báo đã tự duyệt", () => {
    expect(writeOutcomeNote({ chapter: { id: 1, blocked: false, warning: null }, autoApprove: true })).toBe("Đã tự duyệt, đang xếp hàng render.");
  });

  it("không blocked + không autoApprove → mời duyệt tay", () => {
    expect(writeOutcomeNote({ chapter: { id: 7, blocked: false, warning: null }, autoApprove: false })).toContain("/chapters/7");
  });
});

describe("hasUnresolvedOpeningGate (LIFE-OPENING-GATE review round 1 blocker) — bộ có chương blocked/pending thì dừng viết thêm", () => {
  it("không chương nào draft, hoặc mọi chương đã đạt cổng (null) → false", () => {
    expect(hasUnresolvedOpeningGate([])).toBe(false);
    expect(hasUnresolvedOpeningGate([{ openingGate: null }, { openingGate: null }])).toBe(false);
  });

  it("có chương blocked → true, dù chương khác null", () => {
    expect(hasUnresolvedOpeningGate([{ openingGate: null }, { openingGate: { status: "blocked", reason: "x" } }])).toBe(true);
  });

  it("có chương pending (viết trên Vercel, chưa chấm) → true", () => {
    expect(hasUnresolvedOpeningGate([{ openingGate: { status: "pending", reason: null } }])).toBe(true);
  });
});
