import { describe, expect, it } from "vitest";
import { moneyChipText, type MoneyChip } from "./money-text";

const CHIP: MoneyChip = { name: "Sử Ký", hours: 529.4, goalHours: 4000, subs: 18, goalSubs: 1000, at: null };

describe("moneyChipText", () => {
  it("AC-2: giờ xem làm tròn nguyên, mốc có dấu chấm nghìn vi-VN", () => {
    expect(moneyChipText(CHIP)).toEqual({ hours: "Giờ xem 529/4.000", subs: "Sub 18/1.000" });
  });

  it("AC-2: thiếu số thì '—' thay cho số, vẫn giữ mốc", () => {
    expect(moneyChipText({ ...CHIP, hours: null, subs: null })).toEqual({ hours: "Giờ xem —/4.000", subs: "Sub —/1.000" });
  });

  it("làm tròn .5 lên", () => {
    expect(moneyChipText({ ...CHIP, hours: 529.5 }).hours).toBe("Giờ xem 530/4.000");
  });
});
