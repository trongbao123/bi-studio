import { describe, expect, it } from "vitest";
import { HISTORY_GENRE } from "@/lib/story/history";
import { hasUnresolvedOpeningGate, unnotifiedUnresolvedOpeningGate } from "@/lib/story/service";
import { isRenderStuck, renderQueueOrder, shouldDispatchHistoryAuto, writeOutcomeNote, type RenderQueueRow } from "./daily";

const row = (o: Partial<RenderQueueRow>): RenderQueueRow => ({ id: 1, channel: "main", genre: "Tiên hiệp", ...o });

describe("lọc video lịch sử khỏi hàng đợi render chung (historyauto lo trọn)", () => {
  it("video lịch sử không vào hàng đợi chung, dù ngày nào", () => {
    const rows = [row({ id: 1, genre: HISTORY_GENRE, channel: "lich-su" }), row({ id: 2, genre: "Tiên hiệp" })];
    expect(renderQueueOrder(rows, "lich-su").map((r) => r.id)).toEqual([2]);
    expect(renderQueueOrder(rows, "chuyen-doi").map((r) => r.id)).toEqual([2]);
  });

  it("renderRank nhỏ dựng trước; video không có hạng xếp sau, giữ thứ tự id", () => {
    const rows = [row({ id: 1, channel: "chuyen-doi" }), row({ id: 2, channel: "chuyen-doi", rank: 2 }), row({ id: 3, channel: "chuyen-doi", rank: 1 }), row({ id: 4, channel: "chuyen-doi" })];
    expect(renderQueueOrder(rows, "chuyen-doi").map((r) => r.id)).toEqual([3, 2, 1, 4]);
  });

  it("kênh phụ (không phải main) render trước kênh gốc", () => {
    const rows = [row({ id: 1, channel: "main" }), row({ id: 2, channel: "chuyen-doi" })];
    expect(renderQueueOrder(rows, "chuyen-doi").map((r) => r.id)).toEqual([2, 1]);
  });

  it("chuyện đời vẫn dựng cả ngày kênh lịch sử (không để cả ngày không video nào lên)", () => {
    const rows = [row({ id: 1, channel: "chuyen-doi" }), row({ id: 2, channel: "main" })];
    expect(renderQueueOrder(rows, "lich-su").map((r) => r.id)).toEqual([1, 2]);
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

describe("writeOutcomeNote (LIFE-OPENING-GATE AC-1, review round 2 #R2-1) — dòng kế tiếp trong tin Telegram báo chương vừa viết", () => {
  it("blocked → luôn báo GIỮ LẠI chờ duyệt tay, dù series bật autoApprove", () => {
    const note = writeOutcomeNote({ chapter: { id: 42, openingGate: { status: "blocked", reason: null }, warning: "Mở đầu chưa đạt: ..." }, autoApprove: true });
    expect(note).toMatch(/GIỮ LẠI/);
    expect(note).toContain("/chapters/42");
    expect(note).toContain("Mở đầu chưa đạt");
  });

  it("[R2-1] pending (chưa chấm, vd Critic hết quota giữa lượt kết) → luôn báo GIỮ LẠI, KHÔNG báo 'đã tự duyệt' dù series bật autoApprove", () => {
    const note = writeOutcomeNote({ chapter: { id: 9, openingGate: { status: "pending", reason: null }, warning: null }, autoApprove: true });
    expect(note).toMatch(/GIỮ LẠI/);
    expect(note).not.toMatch(/đã tự duyệt/i);
    expect(note).toContain("/chapters/9");
  });

  it("openingGate null + autoApprove → báo đã tự duyệt", () => {
    expect(writeOutcomeNote({ chapter: { id: 1, openingGate: null, warning: null }, autoApprove: true })).toBe("Đã tự duyệt, đang xếp hàng render.");
  });

  it("openingGate null + không autoApprove → mời duyệt tay", () => {
    expect(writeOutcomeNote({ chapter: { id: 7, openingGate: null, warning: null }, autoApprove: false })).toContain("/chapters/7");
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

describe("unnotifiedUnresolvedOpeningGate (review round 2, minor) — báo Telegram đúng 1 lần khi bộ đứng vì cổng", () => {
  it("chương blocked/pending CHƯA báo (notifiedStuck falsy) → có trong danh sách cần báo", () => {
    const blocked = { id: 1, openingGate: { status: "blocked" as const, reason: "x" } };
    const pending = { id: 2, openingGate: { status: "pending" as const, reason: null } };
    expect(unnotifiedUnresolvedOpeningGate([blocked, pending]).map((c) => c.id)).toEqual([1, 2]);
  });

  it("chương ĐÃ báo (notifiedStuck: true) → không báo lại", () => {
    const already = { id: 1, openingGate: { status: "blocked" as const, reason: "x", notifiedStuck: true } };
    expect(unnotifiedUnresolvedOpeningGate([already])).toEqual([]);
  });

  it("openingGate null (đạt cổng) → không có trong danh sách", () => {
    expect(unnotifiedUnresolvedOpeningGate([{ id: 1, openingGate: null }])).toEqual([]);
  });
});
