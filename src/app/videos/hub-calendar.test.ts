import { describe, expect, it } from "vitest";
import { buildCalendar } from "./hub-calendar";
import { hubCard } from "./__tests__/hub-fixture";
import { toHubItems } from "./hub-model";

const NOW = new Date("2026-12-23T17:30:00Z");

const ITEMS = toHubItems({
  waits: new Map(),
  cards: [
    hubCard({ id: 1, status: "rendering", pct: 0.25, chapterNo: 41, publishAt: "2026-12-25T12:00:00Z" }),
    hubCard({ id: 2, status: "queued", chapterNo: 42, publishAt: "2026-12-31T12:00:00Z" }),
    hubCard({ id: 3, status: "queued", chapterNo: 40, publishAt: "2027-01-02T12:00:00Z" }),
    hubCard({ id: 4, status: "published", publishAt: "2026-12-25T13:00:00Z", shortClip: { title: "Short", score: null } }),
    hubCard({ id: 5, status: "published", publishAt: "2026-12-20T12:00:00Z" }),
  ],
});

describe("lịch đăng", () => {
  it("AC-2: 7 ngày theo giờ Việt Nam, ô có giờ, chương, trạng thái; ngày trống", () => {
    const { days } = buildCalendar({ items: ITEMS, now: NOW });

    expect(days).toHaveLength(7);
    expect(days[0]).toMatchObject({ label: "Hôm nay 24/12", isToday: true, slots: [] });
    expect(days[1]?.slots[0]).toMatchObject({ id: 1, time: "19:00", chapter: "Ch.41", state: "Đang dựng 25%" });
    expect(days[3]?.label).toBe("CN 27/12");
    expect(days[1]?.slots).toHaveLength(1);
  });

  it("AC-2: video hẹn sau 7 ngày vẫn có lối xem, Short và lịch đã qua không tính", () => {
    const { later } = buildCalendar({ items: ITEMS, now: NOW });

    expect(later.map((slot) => [slot.id, slot.date])).toEqual([[2, "31/12"], [3, "2/1"]]);
  });

  it("AC-2: ngày có nhiều video thì mở được từng video; video đã lên sóng ghi Đã đăng", () => {
    const cards = [
      hubCard({ id: 6, status: "published", publishAt: "2026-12-23T17:10:00Z" }),
      hubCard({ id: 7, status: "ready", publishAt: "2026-12-24T12:00:00Z" }),
    ];
    const { days } = buildCalendar({ items: toHubItems({ cards, waits: new Map() }), now: NOW });

    expect(days[0]?.slots.map((slot) => [slot.id, slot.state])).toEqual([[6, "Đã đăng"], [7, "Chờ đăng"]]);
  });
});
