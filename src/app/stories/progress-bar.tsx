import "./stories.css";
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
 * Thanh tiến độ năm màu kèm chú giải chữ và số chương từng ô.
 * @param props - số chương theo ô và tổng
 * @returns thanh và chú giải
 */
export function ProgressBar(props: ProgressBarProps) {
  const { progress, total } = props;
  const filled = BUCKET_STYLE.filter(({ bucket }) => progress[bucket] > 0);
  const segments = filled.map(({ bucket, color }) => <span key={bucket} style={{ width: `${(progress[bucket] / total) * PERCENT}%`, background: color }} />);
  const legend = filled.map(({ bucket, label, color }) => (
    <li key={bucket}><i style={{ background: color }} />{label} <b>{progress[bucket]}</b></li>
  ));

  return (
    <div className="st-mix">
      <div className="st-mix-bar" role="img" aria-label={`Tiến độ ${total} chương`}>{segments}</div>
      <ul className="st-legend">{legend}</ul>
    </div>
  );
}
