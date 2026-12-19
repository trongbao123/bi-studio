import { describe, expect, it } from "vitest";
import { WebWriteEventKind } from "./enums/WebWriteEventKind.enum";
import { describeActiveWrite } from "./web-writer-board";
import { appendWebWriteEvent, type WebWriteEvent } from "./web-writer-log";

/**
 * Sự kiện mẫu ở phút thứ `minute`.
 * @param minute - phút tính từ 10:00 UTC
 * @returns sự kiện nhận hồi của chương 1
 */
function eventAt(minute: number): WebWriteEvent {
  const at = new Date(Date.UTC(2026, 11, 19, 10, minute)).toISOString();

  return { at, chapterId: 1, kind: WebWriteEventKind.PartAccepted, part: minute };
}

describe("web writer board log", () => {
  it("AC-B1 the newest event comes first", () => {
    const log = appendWebWriteEvent([eventAt(1)], eventAt(2), 10);

    expect(log.map((event) => event.part)).toEqual([2, 1]);
  });

  it("AC-B1 the log keeps only the newest events up to the cap", () => {
    const older = [eventAt(3), eventAt(2), eventAt(1)];
    const log = appendWebWriteEvent(older, eventAt(4), 3);

    expect(log.map((event) => event.part)).toEqual([4, 3, 2]);
  });
});

describe("web writer board active write", () => {
  const now = new Date("2026-12-19T10:20:00Z");
  const claimedAt = new Date("2026-12-19T10:00:00Z");

  it("AC-B2 progress is words over target, capped at 100%", () => {
    const active = describeActiveWrite({ claimedAt, lastActivityAt: claimedAt, words: 4500, parts: 3, target: 9000, now });
    const overshoot = describeActiveWrite({ claimedAt, lastActivityAt: claimedAt, words: 12000, parts: 5, target: 9000, now });

    expect(active.progress).toBe(0.5);
    expect(overshoot.progress).toBe(1);
  });

  it("AC-B3 a write with no new part for a long time is flagged stalled", () => {
    const recent = new Date("2026-12-19T10:15:00Z");
    const fresh = describeActiveWrite({ claimedAt, lastActivityAt: recent, words: 900, parts: 1, target: 9000, now });
    const stalled = describeActiveWrite({ claimedAt, lastActivityAt: claimedAt, words: 0, parts: 0, target: 9000, now });

    expect(fresh.idleMinutes).toBe(5);
    expect(fresh.isStalled).toBe(false);
    expect(stalled.isStalled).toBe(true);
  });

  it("AC-B3 minutes left before the chapter is handed out again", () => {
    const recent = new Date("2026-12-19T10:15:00Z");
    const active = describeActiveWrite({ claimedAt, lastActivityAt: recent, words: 900, parts: 1, target: 9000, now });

    expect(active.leaseLeftMinutes).toBe(35);
  });
});
