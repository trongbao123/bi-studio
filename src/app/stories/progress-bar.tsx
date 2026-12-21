import { BUCKET_STYLE } from "./constants/stories.constant";
import type { ProgressBucket } from "./enums/ProgressBucket.enum";

/** Đổi tỉ lệ sang phần trăm. */
const PERCENT = 100;

/** Thuộc tính thanh tiến độ. */
interface ProgressBarProps {
  /** Số chương theo ô. */
  progress: Record<ProgressBucket, number>;
  /** Tổng số chương. */
  total: number;
}

/**
 * Thanh tiến độ năm màu kèm số chương từng ô.
 * @param props - số chương theo ô và tổng
 * @returns thanh và chú thích
 */
export function ProgressBar(props: ProgressBarProps) {
  const { progress, total } = props;
  const filled = BUCKET_STYLE.filter(({ bucket }) => progress[bucket] > 0);
  const segments = filled.map(({ bucket, color }) => <span key={bucket} style={{ width: `${(progress[bucket] / total) * PERCENT}%`, background: color }} />);
  const legend = filled.map(({ bucket, label, color }) => (
    <li key={bucket} title={label} className="flex items-center gap-1"><span className="size-2 rounded-sm" style={{ background: color }} />{progress[bucket]}<span className="sr-only">{label}</span></li>
  ));

  return (
    <div>
      <div className="flex h-2 gap-px overflow-hidden rounded-full bg-[var(--line,#232835)]" role="img" aria-label={`Tiến độ ${total} chương`}>{segments}</div>
      <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[13.5px] tabular-nums">{legend}</ul>
    </div>
  );
}
