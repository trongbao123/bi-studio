/** Định dạng số kiểu Việt Nam. */
const LOCALE = "vi-VN";

/** Rộng cột số khi có đơn vị. */
const FIGURE_COLUMN_WITH_UNIT = "grid-cols-[8rem_minmax(0,1fr)_9rem]";

/** Rộng cột số khi không có đơn vị. */
const FIGURE_COLUMN_PLAIN = "grid-cols-[8rem_minmax(0,1fr)_7rem]";

/** Phần trăm đầy thanh. */
const PERCENT_FULL = 100;

/** Chữ số liệu chưa có. */
const NO_FIGURE_TEXT = "—";

/** Thuộc tính một thanh tiến độ tới mốc. */
interface GoalBarProps {
  /** Nhãn của thanh. */
  label: string;
  /** Phần trăm tới mốc, 0–100. */
  percent: number;
  /** Số hiện có; null khi chưa có số. */
  value: number | null;
  /** Mốc cần đạt. */
  goal: number;
  /** Đơn vị hiện sau mốc, vd "giờ". */
  unit?: string;
}

/**
 * Số nguyên theo định dạng vi-VN, hoặc gạch ngang khi chưa có số.
 * @param value - số cần hiện
 * @returns chữ hiển thị
 */
function formatFigure(value: number | null): string {
  return value === null ? NO_FIGURE_TEXT : Math.round(value).toLocaleString(LOCALE);
}

/**
 * Một thanh tiến độ tới mốc kèm số "hiện có / mốc".
 * @param props - nhãn, phần trăm, số hiện có, mốc và đơn vị tuỳ chọn
 * @returns hàng tiến độ
 */
export function GoalBar({ label, percent, value, goal, unit }: GoalBarProps) {
  const goalText = goal.toLocaleString(LOCALE);
  const unitText = unit ? ` ${unit}` : "";
  const columnsClass = unit ? FIGURE_COLUMN_WITH_UNIT : FIGURE_COLUMN_PLAIN;
  const figureText = `${formatFigure(value)} / ${goalText}${unitText}`;

  return (
    <div className={`mt-2 grid ${columnsClass} items-center gap-3 text-sm`}>
      <span>{label}</span>
      <div role="progressbar" aria-label={`${label} ${percent}%`} aria-valuemin={0} aria-valuemax={PERCENT_FULL} aria-valuenow={percent} className="h-2 overflow-hidden rounded bg-panel-2">
        <i className="block h-full bg-accent-2" style={{ width: `${percent}%` }} />
      </div>
      <span className="tabular text-right">{figureText}</span>
    </div>
  );
}
