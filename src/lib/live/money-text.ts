/** Một kênh trên thanh trên: giờ xem 12 tháng / 4.000 và sub / 1.000 (mốc YouTube Partner). */
export type MoneyChip = {
  /** Tên kênh hiển thị. */
  name: string;
  /** Giờ xem 12 tháng; `null` = chưa có số. */
  hours: number | null;
  /** Mốc giờ xem. */
  goalHours: number;
  /** Số sub; `null` = chưa có số. */
  subs: number | null;
  /** Mốc sub. */
  goalSubs: number;
  /** Thời điểm đồng bộ (epoch ms); `null` = chưa đồng bộ. */
  at: number | null;
};

/** Hai cụm chữ hiển thị của một kênh. */
export type MoneyChipText = {
  /** Vd "Giờ xem 529/4.000". */
  hours: string;
  /** Vd "Sub 18/1.000". */
  subs: string;
};

/** Thay cho số chưa có. */
const MISSING_FIGURE = "—";

/** Định dạng số nguyên vi-VN (dấu chấm nghìn). */
const figureFormat = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });

/** Số làm tròn nguyên theo vi-VN; thiếu số thì `MISSING_FIGURE`. */
function figureText(value: number | null): string {
  if (value === null) return MISSING_FIGURE;

  return figureFormat.format(value);
}

/** Chữ "Giờ xem x/mốc" và "Sub y/mốc" của một kênh; thiếu số thì "—" nhưng vẫn ghi mốc. */
export function moneyChipText(chip: MoneyChip): MoneyChipText {
  const goalHours = figureText(chip.goalHours);
  const goalSubs = figureText(chip.goalSubs);

  const hours = `Giờ xem ${figureText(chip.hours)}/${goalHours}`;
  const subs = `Sub ${figureText(chip.subs)}/${goalSubs}`;

  return { hours, subs };
}
