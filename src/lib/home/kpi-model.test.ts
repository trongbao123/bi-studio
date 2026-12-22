import { describe, expect, it } from "vitest";
import { DeltaDirection } from "./enums/DeltaDirection.enum";
import { KpiKey } from "./enums/KpiKey.enum";
import { KpiTone } from "./enums/KpiTone.enum";
import { buildKpiCards, type KpiModelInput } from "./kpi-model";

const FULL: KpiModelInput = {
  health: { channel: "all", views: 5000, videoCount: 10, ctr: 3.84, min2: 43.2 },
  previous: { ctr: 4.22, min2: 41.1 },
  views: { total: 3696, weekPercent: 10 },
  published: { current: 24, previous: 21 },
};

const byKey = (cards: ReturnType<typeof buildKpiCards>, key: KpiKey) => cards.find((card) => card.key === key);

describe("buildKpiCards", () => {
  it("AC-3: bốn thẻ theo thứ tự lượt xem, CTR, giữ chân phút 2, video đã đăng", () => {
    const cards = buildKpiCards(FULL);

    expect(cards.map((card) => card.key)).toEqual([KpiKey.Views, KpiKey.Ctr, KpiKey.Retention, KpiKey.Published]);
    expect(cards.map((card) => card.label)).toEqual(["Lượt xem 28 ngày", "CTR", "Giữ chân phút 2", "Video đã đăng"]);
  });

  it("AC-3/AC-4: giá trị hiển thị, CTR 3,8% trung tính, giữ chân 43% trung tính", () => {
    const cards = buildKpiCards(FULL);

    expect(byKey(cards, KpiKey.Views)?.valueText).toBe("3.696");
    expect(byKey(cards, KpiKey.Ctr)).toMatchObject({ valueText: "3,8%", tone: KpiTone.Neutral });
    expect(byKey(cards, KpiKey.Retention)).toMatchObject({ valueText: "43%", tone: KpiTone.Neutral });
    expect(byKey(cards, KpiKey.Published)?.valueText).toBe("24");
  });

  it("AC-4: CTR 4,0 → xanh, giữ chân 34 → vàng", () => {
    const cards = buildKpiCards({ ...FULL, health: { ...FULL.health, ctr: 4, min2: 34 } });

    expect(byKey(cards, KpiKey.Ctr)?.tone).toBe(KpiTone.Good);
    expect(byKey(cards, KpiKey.Retention)?.tone).toBe(KpiTone.Low);
  });

  it("AC-5: delta lượt xem theo %, CTR/giữ chân theo điểm, số video theo số đếm, kèm chữ so sánh", () => {
    const cards = buildKpiCards(FULL);

    expect(byKey(cards, KpiKey.Views)).toMatchObject({ delta: { direction: DeltaDirection.Up, text: "▲ 10%" }, compareText: "so với 7 ngày trước" });
    expect(byKey(cards, KpiKey.Ctr)?.delta).toEqual({ direction: DeltaDirection.Down, text: "▼ 0,4 điểm" });
    expect(byKey(cards, KpiKey.Retention)?.delta).toEqual({ direction: DeltaDirection.Up, text: "▲ 2,1 điểm" });
    expect(byKey(cards, KpiKey.Published)).toMatchObject({ delta: { direction: DeltaDirection.Up, text: "▲ 3" }, compareText: "so với 28 ngày trước" });
  });

  it("AC-5: thiếu mốc so sánh thì ẩn delta và chữ so sánh", () => {
    const cards = buildKpiCards({ ...FULL, previous: null, views: { total: 3696, weekPercent: null }, published: { current: 24, previous: null } });

    expect(cards.every((card) => card.delta === null && card.compareText === null)).toBe(true);
  });

  it("AC-3: thiếu số thì hiện — chứ không phải 0", () => {
    const cards = buildKpiCards({ health: { channel: "all", views: null, videoCount: 0, ctr: null, min2: null }, previous: null, views: { total: null, weekPercent: null }, published: { current: 0, previous: null } });

    expect(cards.map((card) => card.valueText)).toEqual(["—", "—", "—", "0"]);
  });
});
